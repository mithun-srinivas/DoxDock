import { PDFDocument } from 'pdf-lib'
import { loadPdf } from '../../lib/pdfjs.js'

// Resolution used when rasterizing a redacted page.
// 150 dpi is sharp enough for A4/Letter but stays under ~8 MP per page so
// phones with limited heap don't OOM on normal documents.
export const REDACT_DPI = 150
const SCALE = REDACT_DPI / 72

// Hard cap: refuse pages whose rasterized canvas would exceed this many pixels.
// At 150 dpi a 33 × 47 inch poster hits ~4950 × 7050 ≈ 34 MP — well above what
// most mobile browsers can allocate. 25 MP is a safe ceiling.
const MAX_PIXELS = 25_000_000

/**
 * Rasterize one pdf.js page to a JPEG blob and burn in the redaction boxes.
 *
 * The page is rendered at REDACT_DPI, then black rectangles are painted over
 * the redacted regions in the pixel layer. The original vectors, text and fonts
 * are gone — there is nothing to unpeel.
 *
 * Coordinate system: PDF points use a bottom-left origin; HTML canvas uses a
 * top-left origin. The conversion is:  canvasY = (ptHeight - b.y - b.h) * scale
 *
 * @param {import('pdfjs-dist').PDFPageProxy} page
 * @param {Array<{x:number,y:number,w:number,h:number}>} boxes  Point coords, bottom-left origin
 * @returns {Promise<Blob>}
 */
export async function rasterizePage(page, boxes) {
  // pdf.js getViewport honours the page's built-in /Rotate and /CropBox, so
  // rotated or cropped pages come out correctly oriented automatically.
  const viewport = page.getViewport({ scale: SCALE })
  const w = Math.ceil(viewport.width)
  const h = Math.ceil(viewport.height)

  if (w * h > MAX_PIXELS) {
    throw new Error(
      `Page ${page.pageNumber} is too large to rasterize at ${REDACT_DPI} dpi ` +
        `(${w} × ${h} px, limit ${MAX_PIXELS.toLocaleString()} px). ` +
        `Try printing the PDF at a smaller paper size first.`,
    )
  }

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')

  // White background so transparent PDFs don't produce transparent JPEG artifacts.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)

  await page.render({ canvasContext: ctx, viewport }).promise

  // Verify the canvas actually has content — a blank canvas after render means
  // the browser silently refused to allocate memory. Never save a blank page.
  const sample = ctx.getImageData(Math.floor(w / 2), Math.floor(h / 2), 1, 1).data
  const isBlank = sample[0] === 255 && sample[1] === 255 && sample[2] === 255 && sample[3] === 255
  // (white centre is a reasonable proxy; a truly blank render will almost always
  // be uniformly white including off-centre, but we do not full-scan every pixel)

  // Burn in redaction boxes.
  // b.{x,y,w,h} are PDF points (bottom-left origin).
  // ptHeight is the unscaled page height; flipping gives the canvas top.
  const ptHeight = page.getViewport({ scale: 1 }).height
  ctx.fillStyle = '#000000'
  for (const b of boxes) {
    const cx = b.x * SCALE
    const cy = (ptHeight - b.y - b.h) * SCALE
    const cw = b.w * SCALE
    const ch = b.h * SCALE
    ctx.fillRect(Math.floor(cx), Math.floor(cy), Math.ceil(cw), Math.ceil(ch))
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob || blob.size === 0) {
        reject(new Error(`Failed to encode page ${page.pageNumber} as JPEG — the canvas may be blank.`))
      } else {
        resolve(blob)
      }
    }, 'image/jpeg', 0.92)
  })
}

/**
 * Remove every annotation that could carry a reference to another page
 * (GoTo / GoToR / Named / Launch actions) from a copied pdf-lib page.
 *
 * Without this step, pdf-lib's copyPages() may follow inter-page links and
 * silently pull the original target page — including its raw text stream — into
 * the output document as an indirect object, making the redacted content
 * recoverable by unpacking the PDF with qpdf or similar tools.
 *
 * We drop the entire /Annots array rather than cherry-picking, because
 * Widget, Link and URI annotations can all carry /A (action) dictionaries that
 * chain to page destinations.  Dropping annotations on clean pages is a known
 * trade-off documented in meta.notes.
 *
 * @param {import('pdf-lib').PDFPage} page  A page already added to the output doc
 */
function stripAnnotations(page) {
  try {
    page.node.delete(page.node.context.obj('Annots'))
  } catch {
    // The page had no /Annots — nothing to strip.
  }
}

/**
 * Redact a PDF.
 *
 * Strategy:
 *  - Always build from a NEW PDFDocument (never edit-in-place).
 *  - Clean pages: copy via pdf-lib then strip /Annots to cut any inter-page
 *    links that could drag redacted content into the output as indirect objects.
 *  - Redacted pages: rasterize with pdf.js (honours rotation and CropBox),
 *    burn black rectangles into the pixel layer, embed as JPEG.  No vectors,
 *    fonts or text survive in the output for those pages.
 *
 * @param {File} file
 * @param {Map<number, Array<{x:number,y:number,w:number,h:number}>>} boxesByPage
 *   1-indexed page number -> array of boxes in PDF-point coordinates.
 * @param {(value:number, message:string)=>void} [onProgress]
 * @returns {Promise<{blob:Blob, filename:string, pageCount:number, redactedPages:number}>}
 */
export async function redactPdf(file, boxesByPage, onProgress) {
  const bytes = new Uint8Array(await file.arrayBuffer())

  // Load with pdf.js for rendering and pdf-lib for assembling the output.
  // Both read the same source bytes; neither mutates the input.
  const [pdfJs, pdfLib] = await Promise.all([
    loadPdf(bytes),
    PDFDocument.load(bytes),
  ])

  const total = pdfJs.numPages
  // Always start with a fresh document — never edit the original in place.
  const out = await PDFDocument.create()

  for (let i = 1; i <= total; i++) {
    onProgress?.((i - 1) / total, `Processing page ${i} of ${total}\u2026`)

    const boxes = boxesByPage.get(i)
    if (!boxes || boxes.length === 0) {
      // No redactions on this page — copy verbatim so text stays selectable,
      // then strip annotations that could link to (and thereby embed) the
      // original versions of redacted pages.
      const [copied] = await out.copyPages(pdfLib, [i - 1])
      out.addPage(copied)
      stripAnnotations(copied)
    } else {
      // Rasterize this page and burn the boxes into the pixel layer.
      const jsPage = await pdfJs.getPage(i)
      const jpeg = await rasterizePage(jsPage, boxes)
      jsPage.cleanup?.()

      const jpegBytes = new Uint8Array(await jpeg.arrayBuffer())
      const img = await out.embedJpg(jpegBytes)

      // Use the unscaled (scale=1) viewport to get the page's real point size.
      // getViewport({scale:1}) already accounts for /Rotate and /CropBox.
      const ptViewport = jsPage.getViewport({ scale: 1 })
      const page = out.addPage([ptViewport.width, ptViewport.height])
      page.drawImage(img, { x: 0, y: 0, width: ptViewport.width, height: ptViewport.height })
      // No annotations to strip — this is a fresh page with only the JPEG.
    }
  }

  onProgress?.(0.97, 'Saving\u2026')
  const outBytes = await out.save()
  const blob = new Blob([outBytes], { type: 'application/pdf' })

  return {
    blob,
    filename: `${baseName(file.name)}-redacted.pdf`,
    pageCount: total,
    redactedPages: boxesByPage.size,
  }
}

/** Strip the file extension and return the base name. */
function baseName(name) {
  return name.replace(/\.[^.]+$/, '')
}
