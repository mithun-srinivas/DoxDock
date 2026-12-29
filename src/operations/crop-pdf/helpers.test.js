import { describe, expect, it, vi } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { cropPdf } from './helpers.js'

vi.mock('../../lib/pdfjs.js', () => ({ loadPdf: vi.fn() }))

/** What a viewer shows of each page: its size and where each text starts, from the top left. */
async function shownPages(data) {
  const task = getDocument({ data: new Uint8Array(data), verbosity: 0 })
  const pdf = await task.promise
  const pages = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale: 1 })
    const { items } = await page.getTextContent()
    const texts = items
      .filter(({ str }) => str.trim())
      .map(({ str, transform }) => {
        const [, , , , x, y] = Util.transform(viewport.transform, transform)
        return [str, Math.round(x), Math.round(y)]
      })
    pages.push({ size: [Math.round(viewport.width), Math.round(viewport.height)], texts })
  }
  await task.destroy()
  return pages
}

/** Pages that look 400 x 300 pt to the reader, with a text in the middle. */
async function makePdf(...pages) {
  const doc = await PDFDocument.create()
  for (const [rotation, left = 0, bottom = 0] of pages) {
    const [width, height] = rotation % 180 ? [300, 400] : [400, 300]
    const page = doc.addPage([width + left * 2, height + bottom * 2])
    page.setRotation(degrees(rotation))
    page.setCropBox(left, bottom, width, height)
    page.drawText('middle', { x: left + width / 2, y: bottom + height / 2, size: 10 })
  }
  return doc.save()
}

const file = (bytes) => ({ arrayBuffer: async () => bytes.slice().buffer })

// Drawn on a canvas at twice the page size: 180 x 120 pt, 150 pt from the left, 100 pt from the top.
const area = { x: 300, y: 200, w: 360, h: 240, canvasWidth: 800, canvasHeight: 600 }
const view = { pageWidth: 400, pageHeight: 300, pageIndex: 0, applyAll: false }

describe('cropPdf', () => {
  it.each([
    ['upright', [0]],
    ['rotated by 90°', [90]],
    ['rotated by 180°', [180]],
    ['rotated by 270°', [270]],
    ['already cropped', [0, 70, 110]],
    ['already cropped and rotated by 90°', [90, 70, 110]],
  ])('keeps the area that was drawn on a page that is %s', async (_page, page) => {
    const bytes = await makePdf(page)
    const [before] = await shownPages(bytes)
    const [after] = await shownPages(await (await cropPdf(file(bytes), { ...area, ...view })).arrayBuffer())

    expect(before).toEqual({ size: [400, 300], texts: [['middle', 200, 150]] })
    expect(after).toEqual({ size: [180, 120], texts: [['middle', 50, 50]] })
  })

  it('applies the area to all pages as they are shown', async () => {
    const bytes = await makePdf([0], [90], [270, 20, 30])
    const blob = await cropPdf(file(bytes), { ...area, ...view, applyAll: true })
    const pages = await shownPages(await blob.arrayBuffer())
    expect(pages).toEqual(Array(3).fill({ size: [180, 120], texts: [['middle', 50, 50]] }))
  })

  it('leaves the other pages alone', async () => {
    const bytes = await makePdf([0], [90])
    const blob = await cropPdf(file(bytes), { ...area, ...view, pageIndex: 1 })
    const pages = await shownPages(await blob.arrayBuffer())
    expect(pages.map(({ size }) => size)).toEqual([
      [400, 300],
      [180, 120],
    ])
  })

  it('rejects an area smaller than 10 pt', async () => {
    const bytes = await makePdf([0])
    await expect(cropPdf(file(bytes), { ...area, ...view, w: 10 })).rejects.toThrow('too small')
  })
})
