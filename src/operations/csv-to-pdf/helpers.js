import { PDFDocument, PDFName } from 'pdf-lib'
import { createGlyphPainter } from '../excel-to-pdf/glyphs.js'
import { cleanText, createTextEngine } from '../excel-to-pdf/textEngine.js'

const PLAIN = { color: '0.2 0.2 0.2 rg' }
const BOLD = { bold: true, color: '0.15 0.15 0.15 rg' }

/** The text of a cell on one line, cut to 60 characters. */
const cellText = (value) =>
  Array.from(cleanText(value || '').replace(/\n/g, ' '))
    .slice(0, 60)
    .join('')

/** Detect the delimiter used in a CSV string. */
function detectDelimiter(text) {
  const firstLine = text.split('\n')[0] || ''
  if (firstLine.split('\t').length > 1) return '\t'
  if (firstLine.split(';').length > firstLine.split(',').length) return ';'
  return ','
}

/** Parse a CSV string into a 2D array of strings, handling quoted fields. */
function parseCSV(text, delimiter) {
  const rows = []
  let current = []
  let field = ''
  let inQuotes = false
  const lines = text.replace(/\r\n?/g, '\n').split('\n')

  for (const line of lines) {
    // Empty trailing line
    if (line === '' && rows.length > 0) continue

    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < line.length && line[i + 1] === '"') {
            field += '"'
            i++ // skip escaped quote
          } else {
            inQuotes = false
          }
        } else {
          field += ch
        }
      } else {
        if (ch === '"') {
          inQuotes = true
        } else if (ch === delimiter) {
          current.push(field)
          field = ''
        } else {
          field += ch
        }
      }
    }
    current.push(field)
    field = ''
    rows.push(current)
    current = []
  }
  return rows
}

/**
 * Convert CSV text to a PDF table.
 *
 * @param {File} file
 * @param {{fontSize:number, showHeader:boolean, orientation:'landscape'|'portrait'}} opts
 * @param {(v:number,m:string)=>void} onProgress
 * @returns {Promise<Blob>}
 */
export async function csvToPdf(file, opts, onProgress) {
  const { fontSize = 8, showHeader = true, orientation = 'landscape' } = opts || {}

  onProgress?.(0.1, 'Reading CSV…')
  const text = await file.text()
  if (!text.trim()) throw new Error('The CSV file is empty.')

  const delimiter = detectDelimiter(text)
  const rows = parseCSV(text, delimiter)
  if (rows.length === 0) throw new Error('No data rows found in the CSV.')

  onProgress?.(0.3, 'Building PDF…')

  const doc = await PDFDocument.create()
  // Draws ₹, Hindi and everything else that the standard PDF fonts lack with the fonts of the device.
  const engine = await createTextEngine(doc, createGlyphPainter())

  const isLandscape = orientation === 'landscape'
  const pageW = isLandscape ? 842 : 595
  const pageH = isLandscape ? 595 : 842
  const margin = 36
  const usableW = pageW - margin * 2
  const usableH = pageH - margin * 2
  const lineHeight = fontSize * 1.4
  const headerH = showHeader ? lineHeight + 4 : 0
  const maxRows = Math.min(rows.length, 2000) // safety cap
  const truncated = rows.length > 2000

  if (truncated) onProgress?.(0.2, `Showing the first 2000 of ${rows.length} rows`)

  // Calculate column widths based on max content width.
  const numCols = rows.reduce((max, r) => Math.max(max, r.length), 0)
  const colWidths = []
  for (let c = 0; c < numCols; c++) {
    let maxW = 40
    for (let r = 0; r < maxRows; r++) {
      const w = engine.width(cellText(rows[r]?.[c]), PLAIN) * fontSize
      if (w > maxW) maxW = w
    }
    colWidths.push(maxW + 12) // padding
  }

  // Scale columns to fit usable width.
  const totalW = colWidths.reduce((a, b) => a + b, 0)
  if (totalW > usableW) {
    const scale = usableW / totalW
    for (let c = 0; c < colWidths.length; c++) colWidths[c] *= scale
  }

  // Paginate rows.
  const rowsPerPage = Math.max(1, Math.floor((usableH - headerH) / lineHeight))
  const pages = []
  let y = 0

  const drawRow = (row, baseline, style) => {
    const page = pages.at(-1)
    let x = margin
    for (let c = 0; c < numCols; c++) {
      const cell = cellText(row?.[c])
      if (cell) {
        const show = engine.show(cell, style, fontSize, page.fonts)
        page.content += `BT ${style.color} ${x.toFixed(2)} ${baseline.toFixed(2)} Td ${show}ET\n`
      }
      x += colWidths[c] || 0
    }
  }

  const startRow = showHeader ? 1 : 0

  for (let r = startRow; r < maxRows; r++) {
    if (y === 0 || y >= rowsPerPage) {
      pages.push({ content: '', fonts: new Map() })
      y = 0
      if (showHeader && r === startRow) {
        drawRow(rows[0], pageH - margin - fontSize, BOLD)
        y = 1 // skip header row slot
      }
    }

    drawRow(rows[r], pageH - margin - headerH - y * lineHeight - fontSize, PLAIN)
    y++

    if (r % 50 === 0) onProgress?.(0.3 + (r / maxRows) * 0.6, `Rendering row ${r}…`)
  }

  onProgress?.(0.95, 'Saving…')
  for (const { content, fonts } of pages) {
    const { node } = doc.addPage([pageW, pageH])
    for (const [name, ref] of fonts) node.setFontDictionary(PDFName.of(name), ref)
    node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(content)))
  }
  engine.finish()
  const bytes = await doc.save()
  onProgress?.(1, 'Done')
  return new Blob([bytes], { type: 'application/pdf' })
}
