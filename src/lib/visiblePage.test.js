import { describe, expect, it } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { addPageNumbers } from '../operations/page-numbers-pdf/helpers.js'
import { stampPdf } from '../operations/pdf-stamp/helpers.js'
import { addWatermark } from '../operations/watermark-pdf/helpers.js'
import { visiblePage } from './visiblePage.js'

/** A page that looks 400 x 300 pt to the reader, whatever its rotation and CropBox origin. */
async function addVisiblePage(doc, rotation, [left, bottom] = [0, 0]) {
  const [width, height] = rotation % 180 ? [300, 400] : [400, 300]
  const page = doc.addPage([width + left * 2, height + bottom * 2])
  page.setRotation(degrees(rotation))
  if (left || bottom) page.setCropBox(left, bottom, width, height)
  return page
}

async function makeFile(rotation, origin) {
  const doc = await PDFDocument.create()
  await addVisiblePage(doc, rotation, origin)
  const bytes = await doc.save()
  return { arrayBuffer: async () => bytes.slice().buffer }
}

/**
 * Where and in which direction a viewer shows each text on page 1. pdf.js cuts text that
 * runs over the page edge, so only the first letter is kept.
 */
async function shownText(blob) {
  const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), verbosity: 0 })
  const page = await (await task.promise).getPage(1)
  const viewport = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  await task.destroy()
  return items
    .filter(({ str }) => str.trim())
    .map(({ str, transform }) => {
      const [a, b, , , x, y] = Util.transform(viewport.transform, transform)
      return {
        letter: str[0],
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        angle: Math.round((Math.atan2(-b, a) * 180) / Math.PI),
      }
    })
}

const TOOLS = {
  'page numbers': (file) => addPageNumbers(file, { position: 'bottom-right', format: 'n-of-total' }),
  'header and footer': (file) =>
    stampPdf(file, { header: 'Header', footer: 'Footer', headerPosition: 'top-left' }),
  'centred watermark': (file) => addWatermark(file, { text: 'DRAFT', angle: 30 }),
  'tiled watermark': (file) => addWatermark(file, { text: 'DRAFT', angle: 30, layout: 'tile' }),
}

const PAGES = [
  ['rotated by 90°', 90],
  ['rotated by 180°', 180],
  ['rotated by 270°', 270],
  ['cropped', 0, [70, 110]],
  ['cropped and rotated by 90°', 90, [70, 110]],
]

describe.each(Object.entries(TOOLS))('%s', (_name, tool) => {
  it.each(PAGES)('looks the same on a page that is %s', async (_page, rotation, origin) => {
    const plain = await shownText(await tool(await makeFile(0)))
    expect(plain.length).toBeGreaterThan(0)
    expect(await shownText(await tool(await makeFile(rotation, origin)))).toEqual(plain)
  })
})

describe('visiblePage', () => {
  it('swaps width and height only on sideways pages', async () => {
    const doc = await PDFDocument.create()
    for (const rotation of [0, 90, 180, 270, -90, 450]) {
      const { width, height } = visiblePage(await addVisiblePage(doc, rotation))
      expect([width, height]).toEqual([400, 300])
    }
  })
})
