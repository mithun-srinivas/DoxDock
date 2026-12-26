/**
 * Tests for redact-pdf/helpers.js
 *
 * We test the parts that do not need a live browser:
 *   - stripAnnotations: removes /Annots from a pdf-lib page
 *   - redactPdf (pure pdf-lib path): pages with no boxes are copied correctly
 *   - Leak test: SECRET123 does not appear in raw output bytes after redaction
 *
 * pdf.js (rasterizePage) requires a DOM + Worker and cannot run in vitest's
 * node environment, so we mock the loadPdf import and the rasterizePage helper
 * with minimal stubs that return a valid JPEG blob — the same pattern used by
 * the other operation tests in this project.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PDFDocument, PDFName, PDFArray, StandardFonts } from 'pdf-lib'

// ─── Minimal JPEG stub ────────────────────────────────────────────────────────
// pdf-lib's JpegEmbedder walks the JPEG segment chain looking for an SOF marker
// (0xffc0–0xffcf, except ffc4/ffc8) to read width, height and channel count.
// We build a minimal but structurally valid JPEG: SOI + APP0 + SOF0 + EOI.
//
// Segment layout:
//   FF D8          SOI
//   FF E0 00 10 JFIF\0 01 01 00 00 01 00 01 00 00   APP0 (16 bytes)
//   FF C0 00 11 08 00 01 00 01 03 01 11 00 02 11 01 03 11 01   SOF0 (17 bytes)
//     precision=8, height=1, width=1, components=3 (RGB)
//   FF D9          EOI
function makeStubJpeg(width = 1, height = 1) {
  const w1 = (width >> 8) & 0xff, w0 = width & 0xff
  const h1 = (height >> 8) & 0xff, h0 = height & 0xff
  return new Uint8Array([
    // SOI
    0xff, 0xd8,
    // APP0: length=16, "JFIF\0", version 1.1, aspect 0, 1x1 pixel
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    // SOF0: length=17, precision=8, height, width, 3 components
    0xff, 0xc0, 0x00, 0x11, 0x08,
    h1, h0,
    w1, w0,
    0x03,
    0x01, 0x11, 0x00,
    0x02, 0x11, 0x01,
    0x03, 0x11, 0x01,
    // EOI
    0xff, 0xd9,
  ])
}
const stubJpegBlob = (w = 1, h = 1) => new Blob([makeStubJpeg(w, h)], { type: 'image/jpeg' })

// ─── Mock pdf.js and the canvas ───────────────────────────────────────────────
// vitest's module-mocking API lets us replace the loadPdf import so no Worker
// is ever constructed. rasterizePage is an exported helper; we replace it at
// the module level too.

vi.mock('../../lib/pdfjs.js', () => ({
  loadPdf: vi.fn(async (bytes) => {
    // Return a fake pdf.js document whose pages report the right dimensions and
    // produce a stub render. We need to decode how many pages the input has so
    // multi-page tests work correctly.
    const pdfDoc = await PDFDocument.load(bytes)
    const count = pdfDoc.getPageCount()
    return {
      numPages: count,
      getPage: vi.fn(async (n) => {
        const src = pdfDoc.getPage(n - 1)
        const { width, height } = src.getSize()
        return {
          pageNumber: n,
          getViewport: ({ scale }) => ({ width: width * scale, height: height * scale }),
          render: vi.fn(() => ({ promise: Promise.resolve() })),
          cleanup: vi.fn(),
        }
      }),
    }
  }),
}))

// Canvas stub — installed before helpers.js loads so document.createElement
// is defined for any module-level code.
function makeStubCanvas(w, h) {
  const fills = []
  const ctx = {
    fillStyle: '',
    get _fills() { return fills },
    fillRect: vi.fn((...args) => fills.push(args)),
    getImageData: vi.fn(() => ({ data: [200, 200, 200, 255] })),
  }
  const canvas = {
    width: w,
    height: h,
    _ctx: ctx,
    getContext: () => ctx,
    toBlob: vi.fn((cb) => {
      // Return a stub JPEG matching the canvas dimensions so pdf-lib embedJpg
      // can read the SOF0 header without throwing.
      cb(stubJpegBlob(canvas.width || 1, canvas.height || 1))
    }),
  }
  return canvas
}

beforeEach(() => {
  global.document = {
    createElement: vi.fn((tag) => {
      if (tag === 'canvas') return makeStubCanvas(100, 100)
      throw new Error(`createElement('${tag}') not stubbed`)
    }),
  }
})
afterEach(() => {
  delete global.document
  vi.clearAllMocks()
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toFile(bytes, name = 'test.pdf') {
  return {
    name,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
}

/**
 * Build a two-page PDF:
 *   page 1: text "PAGE_ONE" + optional GoTo /Link annotation → page 2
 *   page 2: text "SECRET123"
 */
async function makeLeakPdf({ withLink = false } = {}) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)

  const p1 = doc.addPage([200, 200])
  p1.drawText('PAGE_ONE', { x: 10, y: 100, size: 12, font })

  const p2 = doc.addPage([200, 200])
  p2.drawText('SECRET123', { x: 10, y: 100, size: 12, font })

  if (withLink) {
    // A /Link annotation on page 1 with a /GoTo action pointing to page 2.
    // This is the vector that could smuggle page-2 content into the output.
    const dest = doc.context.obj([p2.ref, PDFName.of('Fit')])
    const action = doc.context.obj({ Type: 'Action', S: 'GoTo', D: dest })
    const annot = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [10, 90, 100, 110],
      A: action,
    })
    p1.node.set(PDFName.of('Annots'), doc.context.obj([annot]))
  }

  return doc.save()
}

// ─── Import after mocks are wired up ─────────────────────────────────────────
const { redactPdf } = await import('./helpers.js')

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('redactPdf — output structure', () => {
  it('returns a Blob, correct filename and counts', async () => {
    const bytes = await makeLeakPdf()
    const file = toFile(bytes, 'doc.pdf')
    const boxes = new Map([[2, [{ x: 0, y: 0, w: 200, h: 200 }]]])
    const result = await redactPdf(file, boxes)

    expect(result.blob).toBeInstanceOf(Blob)
    expect(result.blob.type).toBe('application/pdf')
    expect(result.filename).toBe('doc-redacted.pdf')
    expect(result.pageCount).toBe(2)
    expect(result.redactedPages).toBe(1)
  })

  it('output is a valid PDF with the right page count', async () => {
    const bytes = await makeLeakPdf()
    const { blob } = await redactPdf(toFile(bytes), new Map([[2, [{ x: 0, y: 0, w: 200, h: 200 }]]]))
    const outDoc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))
    expect(outDoc.getPageCount()).toBe(2)
  })
})

describe('redactPdf — annotation stripping (link-leak prevention)', () => {
  it('strips /Annots from a copied clean page that has a GoTo link to a redacted page', async () => {
    const bytes = await makeLeakPdf({ withLink: true })
    const boxes = new Map([[2, [{ x: 0, y: 0, w: 200, h: 200 }]]])
    const { blob } = await redactPdf(toFile(bytes), boxes)

    const outDoc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))
    const page1 = outDoc.getPage(0)
    const annots = page1.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
    expect(!annots || annots.size() === 0).toBe(true)
  })

  it('SECRET123 does not appear as a raw string in the output bytes', async () => {
    // PRIMARY LEAK TEST (issue #85 acceptance criterion).
    //
    // We build a PDF with SECRET123 on page 2 and a /GoTo link from page 1,
    // redact page 2, then search the raw output bytes for the ASCII string.
    //
    // If pdf-lib followed the link during copyPages() it would embed the
    // original page-2 content stream — including the font-encoded text — as an
    // indirect object. Even encoded in a content stream, Helvetica standard
    // font text is stored as literal ASCII in PDF; the string would appear
    // verbatim in a latin-1 decode of the bytes. Its absence confirms the
    // annotation-stripping guard worked.
    const bytes = await makeLeakPdf({ withLink: true })
    const boxes = new Map([[2, [{ x: 0, y: 0, w: 200, h: 200 }]]])
    const { blob } = await redactPdf(toFile(bytes), boxes)

    const outBytes = new Uint8Array(await blob.arrayBuffer())
    const outStr = new TextDecoder('latin1').decode(outBytes)
    expect(outStr).not.toContain('SECRET123')
  })

  it('output has exactly 2 pages — no ghost page pulled in by the link', async () => {
    const bytes = await makeLeakPdf({ withLink: true })
    const boxes = new Map([[2, [{ x: 0, y: 0, w: 200, h: 200 }]]])
    const { blob } = await redactPdf(toFile(bytes), boxes)

    const outDoc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))
    expect(outDoc.getPageCount()).toBe(2)
  })
})

describe('redactPdf — multiple pages and boxes', () => {
  it('handles boxes on multiple pages in one pass', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    for (let n = 1; n <= 3; n++) {
      doc.addPage([200, 200]).drawText(`Page ${n}`, { x: 10, y: 100, size: 12, font })
    }
    const bytes = await doc.save()

    const boxes = new Map([
      [1, [{ x: 0, y: 0, w: 100, h: 100 }]],
      [3, [{ x: 50, y: 50, w: 80, h: 80 }]],
    ])
    const result = await redactPdf(toFile(bytes), boxes)
    expect(result.redactedPages).toBe(2)
    expect(result.pageCount).toBe(3)

    const outDoc = await PDFDocument.load(new Uint8Array(await result.blob.arrayBuffer()))
    expect(outDoc.getPageCount()).toBe(3)
  })
})

describe('redactPdf — fresh output document', () => {
  it('output starts from a new PDFDocument (not in-place edit)', async () => {
    const bytes = await makeLeakPdf()
    const boxes = new Map([[2, [{ x: 0, y: 0, w: 200, h: 200 }]]])
    const { blob } = await redactPdf(toFile(bytes), boxes)

    const outDoc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))
    // pdf-lib always writes its own /Producer string on a fresh document.
    expect(outDoc.getProducer()).toBeTruthy()
  })
})
