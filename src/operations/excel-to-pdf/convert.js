import { PDFDocument, PDFName } from 'pdf-lib'
import { baseName } from '../../lib/format.js'
import { PAGE_SIZES } from '../../lib/pdfLayout.js'
import { NOT_CALCULATED, readSheet } from './readWorkbook.js'
import { MIN_FIT_FONT_SIZE, layoutSheet, pageSegments } from './layout.js'
import { cleanText, createTextEngine } from './textEngine.js'

const MARGIN = 28
const FOOTER = 14 // height kept free above the bottom margin for the sheet name
const LINE_COLOR = '0.8 0.83 0.87'

export const DEFAULT_OPTIONS = {
  sheets: null, // names; null = every visible sheet
  orientation: 'landscape',
  pageSize: 'A4',
  scale: 'fit', // or a percentage
  headerRows: 'auto', // or a number
}

const n = (value) => String(Math.round(value * 100) / 100)
const plural = (count, word) => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`

const channels = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const paint = (hex) => `${channels(hex).map(n).join(' ')} rg `
const luminance = (hex) => {
  const [r, g, b] = channels(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The cell's own colour, or black/white if that could not be read on the background we draw. */
export function readableColor(color = '1a1f29', background = 'ffffff') {
  const [a, b] = [luminance(color), luminance(background)]
  if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 2) return color
  return b > 0.18 ? '000000' : 'ffffff'
}

function drawPage({ layout, page, segments, band, text, top, bodyWidth, footer }) {
  const { header, size, lineH, padX, padY, covered } = layout
  const used = new Map()
  let fills = ''
  let grid = ''
  let words = ''
  const inBand = (c) => c >= band.from && c < band.to

  for (const strip of [...header, ...page.strips]) {
    for (let c = band.from; c < band.to; c++) {
      if (covered.get(strip.row)?.has(c)) continue
      const x = band.x[c - band.from]
      const w = band.x[c - band.from + 1] - x
      grid += `${n(MARGIN + x)} ${n(top - strip.y - strip.height)} ${n(w)} ${n(strip.height)} re `
    }
  }

  for (const { box, y, height, from, to } of segments) {
    const left = Math.max(box.left, band.from)
    const right = Math.min(box.right, band.to - 1)
    if (left > right) continue
    const x = band.x[left - band.from]
    const w = band.x[right - band.from + 1] - x
    const rect = `${n(MARGIN + x)} ${n(top - y - height)} ${n(w)} ${n(height)} re `
    if (box.fill) fills += `${paint(box.fill)}${rect}f `
    if (box.left !== box.right || box.top !== box.bottom) grid += rect

    // The text of a merged area that is cut between two column groups goes with its first column.
    if (!inBand(box.left)) continue
    const block = (to - from) * lineH
    const whole = from === 0 && to === box.lines.length
    const inset = box.top !== box.bottom && whole ? Math.max(padY, (height - block) / 2) : padY
    const color = paint(readableColor(box.color, box.fill))
    for (let i = from; i < to; i++) {
      const line = box.lines[i]
      if (!line.trim()) continue
      let dx = padX
      if (box.align !== 'left') {
        const slack = w - text.width(line, box) * size
        dx = Math.max(0, box.align === 'right' ? slack - padX : slack / 2)
      }
      const baseline = top - y - inset - (i - from) * lineH - size * 1.02
      words += `BT ${color}${n(MARGIN + x + dx)} ${n(baseline)} Td ${text.show(line, box, size, used)}ET\n`
    }
  }

  const label = text.wrap(footer, {}, bodyWidth / 7)[0]
  words += `BT 0.42 0.46 0.53 rg ${MARGIN} ${MARGIN} Td ${text.show(label, {}, 7, used)}ET`
  return { content: `${fills}\n${LINE_COLOR} RG 0.4 w ${grid}S\n${words}`, used }
}

function describe(sheet, layout, notices) {
  const where = `“${sheet.name}”`
  const left = [
    layout.hiddenRows && plural(layout.hiddenRows, 'hidden row'),
    layout.hiddenCols && plural(layout.hiddenCols, 'hidden column'),
  ].filter(Boolean)
  if (left.length) notices.push(`${where}: ${left.join(' and ')} left out, as when printing.`)
  if (layout.shrunk) notices.push(`${where}: long stretches of blank rows or columns were shortened.`)
  if (layout.bands.length > 1) {
    notices.push(
      `${where} is too wide for one page${
        layout.size <= MIN_FIT_FONT_SIZE ? ` even with ${MIN_FIT_FONT_SIZE} pt text` : ' at this scale'
      }, so its columns continue on further pages (${layout.bands.length} pages across).`,
    )
  }
  if (layout.headerTooTall) {
    notices.push(`${where}: the header rows take up more than half a page, so they are not repeated.`)
  }
}

/**
 * Convert a workbook to a PDF.
 *
 * @param {File} file
 * @param {Partial<typeof DEFAULT_OPTIONS> & {sheets:string[]}} options
 * @param {(value:number, message:string)=>void} onProgress
 * @param {ReturnType<import('./glyphs.js').createGlyphPainter>} painter
 * @returns {Promise<{bytes:Uint8Array, pages:number, notices:string[]}>}
 */
export async function convertWorkbook(file, options, onProgress, painter) {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  if (!opts.sheets?.length) throw new Error('Select at least one sheet.')

  const doc = await PDFDocument.create()
  doc.setTitle(baseName(file.name || 'Spreadsheet'))
  doc.setProducer('DoxDock')
  doc.setCreator('DoxDock')
  const text = await createTextEngine(doc, painter)

  const [short, long] = PAGE_SIZES[opts.pageSize] || PAGE_SIZES.A4
  const pageSize = opts.orientation === 'portrait' ? [short, long] : [long, short]
  const body = { width: pageSize[0] - MARGIN * 2, height: pageSize[1] - MARGIN * 2 - FOOTER }

  const notices = []
  const empty = []
  const uncalculated = []

  for (const [index, name] of opts.sheets.entries()) {
    const share = (part) => 0.02 + (0.93 * (index + part)) / opts.sheets.length
    onProgress?.(share(0), `Reading “${name}”…`)
    const sheet = await readSheet(file, name, (rows) =>
      onProgress?.(
        share(0.4 * (1 - 1 / (1 + rows / 5000))),
        `Reading “${name}”: row ${rows.toLocaleString('en')}…`,
      ),
    )
    onProgress?.(share(0.4), `Laying out “${name}”…`)
    const layout = layoutSheet(sheet, body, opts, text)
    if (!layout) {
      empty.push(name)
      continue
    }
    describe(sheet, layout, notices)
    uncalculated.push(...sheet.notCalculated.map((ref) => `${name}!${ref}`))

    const total = layout.pages.length * layout.bands.length
    let done = 0
    for (const band of layout.bands) {
      for (const { page, segments } of pageSegments(layout)) {
        const pdfPage = doc.addPage(pageSize)
        const { content, used } = drawPage({
          layout,
          page,
          segments,
          band,
          text,
          top: pageSize[1] - MARGIN,
          bodyWidth: body.width,
          footer: cleanText(`${name.replace(/\s+/g, ' ')} · page ${++done} of ${total}`),
        })
        for (const [font, ref] of used) pdfPage.node.setFontDictionary(PDFName.of(font), ref)
        pdfPage.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(content)))
        if (done % 10 === 0)
          onProgress?.(share(0.5 + (0.5 * done) / total), `“${name}”: page ${done} of ${total}…`)
      }
    }
  }

  if (!doc.getPageCount()) {
    throw new Error('There is nothing to print: the selected sheets have no visible cells with content.')
  }
  if (empty.length) {
    notices.push(
      `Skipped ${empty.map((s) => `“${s}”`).join(', ')}: no cells with content (charts and pictures are not converted).`,
    )
  }
  if (uncalculated.length) {
    const more = uncalculated.length > 5 ? ' and more' : ''
    notices.push(
      `${plural(uncalculated.length, 'formula')} had no saved result, so “${NOT_CALCULATED}” is printed instead of a value (${uncalculated.slice(0, 5).join(', ')}${more}). Open the workbook in Excel or LibreOffice, save it, and convert it again.`,
    )
  }
  if (text.missing.size) {
    const list = [...text.missing].slice(0, 12)
    notices.push(
      `No font on this device has ${plural(text.missing.size, 'character')} used in this workbook, so boxes are printed in their place: ${list
        .map((ch) => `${ch} (U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})`)
        .join(', ')}${text.missing.size > list.length ? ' and more' : ''}.`,
    )
  }

  onProgress?.(0.96, 'Saving PDF…')
  text.finish()
  const bytes = await doc.save({ objectsPerTick: Infinity })
  onProgress?.(1, 'Done')
  return { bytes, pages: doc.getPageCount(), notices }
}
