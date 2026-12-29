import { describe, it, expect } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { MM_TO_PT, IN_TO_PT, toPoints, resolveMargins, addPdfMargins } from './helpers.js'

async function makeSamplePdf(sizes = [[200, 300], [400, 500]]) {
  const doc = await PDFDocument.create()
  for (const [w, h] of sizes) {
    doc.addPage([w, h])
  }
  const bytes = await doc.save()
  return { arrayBuffer: async () => bytes }
}

/** What a viewer shows of page 1: its size and where each text starts, from the top left. */
async function shownPage(blob) {
  const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), verbosity: 0 })
  const page = await (await task.promise).getPage(1)
  const viewport = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  await task.destroy()
  const texts = items
    .filter(({ str }) => str.trim())
    .map(({ str, transform }) => {
      const [, , , , x, y] = Util.transform(viewport.transform, transform)
      return [str, Math.round(x), Math.round(y)]
    })
  return { size: [Math.round(viewport.width), Math.round(viewport.height)], texts }
}

describe('toPoints', () => {
  it('converts mm and inches to PDF points', () => {
    expect(toPoints(25.4, 'mm')).toBeCloseTo(72, 4)
    expect(toPoints(1, 'in')).toBeCloseTo(IN_TO_PT, 4)
    expect(toPoints(0, 'mm')).toBe(0)
  })

  it('rejects negative values, NaN, and unknown units', () => {
    expect(() => toPoints(-5, 'mm')).toThrow()
    expect(() => toPoints('abc', 'mm')).toThrow()
    expect(() => toPoints(10, 'cm')).toThrow()
  })
})

describe('resolveMargins', () => {
  it('returns uniform margins on all four sides', () => {
    const m = resolveMargins({ mode: 'uniform', unit: 'in', uniform: 0.5 })
    expect(m).toEqual({ top: 36, right: 36, bottom: 36, left: 36 })
  })

  it('returns per-side margins in mm', () => {
    const m = resolveMargins({
      mode: 'per-side',
      unit: 'mm',
      top: 10,
      right: 20,
      bottom: 30,
      left: 40,
    })
    expect(m.top).toBeCloseTo(10 * MM_TO_PT, 4)
    expect(m.right).toBeCloseTo(20 * MM_TO_PT, 4)
    expect(m.bottom).toBeCloseTo(30 * MM_TO_PT, 4)
    expect(m.left).toBeCloseTo(40 * MM_TO_PT, 4)
  })
})

describe('addPdfMargins', () => {
  it('expands every page by uniform margins in inches', async () => {
    const file = await makeSamplePdf([[200, 300], [400, 500]])
    const blob = await addPdfMargins(file, { mode: 'uniform', unit: 'in', uniform: 1 })
    const out = await PDFDocument.load(await blob.arrayBuffer())
    const sizes = out.getPages().map((p) => {
      const { width, height } = p.getSize()
      return [Math.round(width), Math.round(height)]
    })
    expect(sizes).toEqual([
      [200 + 144, 300 + 144],
      [400 + 144, 500 + 144],
    ])
  })

  it('expands pages by per-side margins in mm', async () => {
    const file = await makeSamplePdf([[200, 300]])
    const blob = await addPdfMargins(file, {
      mode: 'per-side',
      unit: 'mm',
      top: 25.4,
      right: 0,
      bottom: 25.4,
      left: 50.8,
    })
    const out = await PDFDocument.load(await blob.arrayBuffer())
    const { width, height } = out.getPages()[0].getSize()
    expect(width).toBeCloseTo(200 + 144, 1)
    expect(height).toBeCloseTo(300 + 144, 1)
  })

  it.each([
    [0, 40, 250],
    [90, 200, 50],
    [180, 160, 200],
    [270, 250, 160],
  ])('keeps a page rotated by %i° the way it was shown', async (rotation, x, y) => {
    const doc = await PDFDocument.create()
    const page = doc.addPage(rotation % 180 ? [300, 200] : [200, 300])
    page.setRotation(degrees(rotation))
    page.drawText('Text', { x, y, size: 12 })
    const bytes = await doc.save()
    const file = { arrayBuffer: async () => bytes }

    const before = await shownPage(new Blob([bytes]))
    const after = await shownPage(
      await addPdfMargins(file, { mode: 'per-side', unit: 'in', top: 1, right: 2, bottom: 3, left: 4 }),
    )

    expect(before.size).toEqual([200, 300])
    expect(after.size).toEqual([200 + 6 * 72, 300 + 4 * 72])
    expect(after.texts).toEqual(before.texts.map(([str, left, top]) => [str, left + 4 * 72, top + 72]))
  })

  it('does not bring back what was cropped away', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([400, 400])
    page.drawText('visible', { x: 150, y: 200, size: 12 })
    page.setCropBox(100, 100, 200, 200)
    const bytes = await doc.save()
    const file = { arrayBuffer: async () => bytes }

    const { size, texts } = await shownPage(await addPdfMargins(file, { unit: 'in', uniform: 1 }))
    expect(size).toEqual([344, 344])
    expect(texts).toEqual([['visible', 50 + 72, 100 + 72]])
  })

  it('stores a font shared by all pages once', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Helvetica')
    for (let i = 0; i < 20; i++) doc.addPage([200, 200]).drawText(`Page ${i + 1}`, { x: 20, y: 20, font })
    const bytes = await doc.save()

    const blob = await addPdfMargins({ arrayBuffer: async () => bytes }, { uniform: 10 })
    const out = await PDFDocument.load(await blob.arrayBuffer())
    const fonts = out.context
      .enumerateIndirectObjects()
      .filter(([, object]) => String(object).includes('/BaseFont /Helvetica'))
    expect(out.getPageCount()).toBe(20)
    expect(fonts).toHaveLength(1)
  })

  it('throws a clear error on invalid PDF input', async () => {
    const badFile = { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }
    await expect(addPdfMargins(badFile)).rejects.toThrow(/Could not read this PDF/)
  })
})
