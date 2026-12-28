import { formatValue } from './numberFormat.js'
import { walkXml } from './xml.js'

// Reads the sheets of an .ods file. The file stores the text that its author saw
// next to each value, so no number formats are needed here.

const MAX_ROWS = 1048576
const MAX_COLS = 16384

// Tables inside these, or inside another table, are not sheets.
const NOT_SHEETS = new Set(['table:dde-links', 'office:annotation', 'draw:frame'])

/** An encrypted .ods is still a zip; only its manifest says that the parts are encrypted. */
export async function isEncryptedOds(zip) {
  return (
    zip.has('META-INF/manifest.xml') && (await zip.text('META-INF/manifest.xml')).includes('encryption-data')
  )
}

// Copies of data from other files are stored as tables too, but are not sheets.
const isLinkedCopy = (name) => /^'\w+:\/\/.*'#/.test(name)

export async function openOds(zip) {
  const content = await zip.text('content.xml')
  const sheets = []
  const hiddenStyles = new Set()
  let style
  let depth = 0
  walkXml(
    content,
    {
      open(name, attrs) {
        if (name === 'style:style') style = attrs['style:name']
        if (name === 'style:table-properties' && attrs['table:display'] === 'false') hiddenStyles.add(style)
        if (NOT_SHEETS.has(name)) depth++
        if (name !== 'table:table' || depth++ > 0) return
        const title = attrs['table:name'] ?? ''
        if (!isLinkedCopy(title))
          sheets.push({ name: title, hidden: hiddenStyles.has(attrs['table:style-name']) })
      },
      close(name) {
        if (name === 'table:table' || NOT_SHEETS.has(name)) depth--
      },
    },
    true,
  )
  return { content, sheets }
}

const repeat = (attrs, what, limit) => Math.min(Number(attrs[`table:number-${what}-repeated`]) || 1, limit)

/**
 * The value of a cell, and its text. Some programs write the value without any text;
 * an empty text means that the number format hides the value, so it stays hidden.
 */
function readCell(attrs, paragraphs) {
  const type = attrs['office:value-type']
  let text = paragraphs.join('\n')
  const noText = !paragraphs.length
  if (type === 'float' || type === 'percentage' || type === 'currency') {
    const value = Number(attrs['office:value'])
    return Number.isFinite(value)
      ? { value, text: noText ? formatValue(value) : text }
      : { value: text, text }
  }
  if (type === 'boolean') {
    const value = attrs['office:boolean-value'] === 'true'
    return { value, text: noText ? String(value).toUpperCase() : text }
  }
  if (noText)
    text =
      attrs[{ string: 'office:string-value', date: 'office:date-value', time: 'office:time-value' }[type]] ??
      ''
  return { value: text, text, date: type === 'date' || type === 'time' }
}

/** Same contract as readXlsxSheet. */
export async function readOdsSheet(book, name, onCell, onRow) {
  const info = { merges: [], hiddenRows: new Set(), hiddenCols: new Set(), frozenRows: 0, hasStyles: false }
  let active = false
  let depth = 0
  let row = 0
  let column = 0
  let columnAt = 0
  let rowTimes = 1
  let rowCells = []
  let cell = null
  let skip = 0 // inside a comment or a drawing
  let inParagraph = 0

  const endCell = () => {
    const { attrs, paragraphs, times, covered } = cell
    // Cells under a merged one keep their old content, but it is not shown.
    const { value, text, date } = covered ? {} : readCell(attrs, paragraphs)
    const missing = !covered && !text && !attrs['office:value-type'] && Boolean(attrs['table:formula'])
    if (text || missing) {
      const entry = missing
        ? { value: null, missing, style: {} }
        : { value, formatted: text, date, style: {} }
      for (let i = 0; i < times; i++) rowCells.push([column + i, entry])
    }
    const [cols, rows] = ['columns', 'rows'].map((k) => Number(attrs[`table:number-${k}-spanned`]) || 1)
    if (cols > 1 || rows > 1)
      info.merges.push({ r0: row, c0: column, r1: row + rows - 1, c1: column + cols - 1 })
    column += times
  }

  walkXml(
    book.content,
    {
      open(tag, attrs) {
        if (tag === 'table:table' && depth++ === 0) active = attrs['table:name'] === name
        if (!active || depth !== 1) return
        if (tag === 'table:table-column') {
          const times = repeat(attrs, 'columns', MAX_COLS - columnAt)
          if (/^(collapse|filter)$/.test(attrs['table:visibility'])) {
            for (let i = 0; i < times; i++) info.hiddenCols.add(columnAt + i)
          }
          columnAt += times
        } else if (tag === 'table:table-row') {
          rowTimes = repeat(attrs, 'rows', MAX_ROWS - row)
          column = 0
          rowCells = []
          rowCells.hidden = /^(collapse|filter)$/.test(attrs['table:visibility'])
          onRow?.(row)
        } else if (tag === 'table:table-cell' || tag === 'table:covered-table-cell') {
          const covered = tag === 'table:covered-table-cell'
          cell = { attrs, covered, paragraphs: [], times: repeat(attrs, 'columns', MAX_COLS - column) }
        } else if (tag === 'office:annotation' || tag.startsWith('draw:')) skip++
        else if (cell && !skip) {
          if (tag === 'text:p' || tag === 'text:h') {
            inParagraph++
            cell.paragraphs.push('')
          } else if (inParagraph) {
            const add = {
              'text:s': ' '.repeat(Number(attrs['text:c']) || 1),
              'text:tab': '\t',
              'text:line-break': '\n',
            }
            cell.paragraphs[cell.paragraphs.length - 1] += add[tag] ?? ''
          }
        }
      },
      text(value) {
        if (cell && inParagraph && !skip) cell.paragraphs[cell.paragraphs.length - 1] += value
      },
      close(tag) {
        if (tag === 'table:table') depth--
        if (!active || depth > 1) return
        if (tag === 'office:annotation' || tag.startsWith('draw:')) skip--
        else if ((tag === 'text:p' || tag === 'text:h') && !skip && cell) inParagraph--
        else if (tag === 'table:table-cell' || tag === 'table:covered-table-cell') {
          endCell()
          cell = null
        } else if (tag === 'table:table-row') {
          // Empty rows can repeat to the end of the sheet; only rows with content are written out.
          if (rowCells.length) {
            for (let i = 0; i < rowTimes; i++) for (const [c, entry] of rowCells) onCell(row + i, c, entry)
          }
          if (rowCells.hidden) for (let i = 0; i < rowTimes; i++) info.hiddenRows.add(row + i)
          row += rowTimes
        }
      },
    },
    true,
  )
  return info
}
