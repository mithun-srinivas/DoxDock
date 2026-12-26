import { isEncryptedOds, openOds, readOdsSheet } from './odsReader.js'
import { columnIndex, openXlsx, readXlsxSheet } from './xlsxReader.js'
import { openZip } from './zip.js'

// Reads .xlsx / .ods into plain, already formatted cells. No layout here.

/** Printed in place of a formula result that the file does not contain. */
export const NOT_CALCULATED = '[not calculated]'

// No part of the file may unpack past this size.
const MAX_UNPACKED_BYTES = 512 * 1024 * 1024

const PASSWORD_MESSAGE =
  'This workbook is protected with a password, so it cannot be read. Open it in Excel or LibreOffice, save a copy without the password, and try again.'

/** Old .xls files and encrypted .xlsx files are both OLE files; only the second has this entry. */
async function isEncryptedXlsx(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const entry = [...'EncryptedPackage'].flatMap((ch) => [ch.charCodeAt(0), 0]) // UTF-16
  for (let at = bytes.indexOf(entry[0]); at >= 0; at = bytes.indexOf(entry[0], at + 1)) {
    if (entry.every((byte, i) => bytes[at + i] === byte)) return true
  }
  return false
}

/** An error whose message is already meant for the person using the tool. */
class ReadableError extends Error {}

/** Open the workbook, or say clearly why that is not possible. */
async function open(file) {
  if (!file?.size) throw new ReadableError('This file is empty (0 bytes).')
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  if ([0xd0, 0xcf, 0x11, 0xe0].every((byte, i) => head[i] === byte)) {
    throw new ReadableError(
      (await isEncryptedXlsx(file))
        ? PASSWORD_MESSAGE
        : 'This is an old Excel 97-2003 (.xls) workbook. Save it as .xlsx in Excel or LibreOffice and try again.',
    )
  }
  if (head[0] !== 0x50 || head[1] !== 0x4b) {
    throw new ReadableError('This does not look like an .xlsx or .ods workbook, whatever its file name says.')
  }
  const zip = await openZip(file, MAX_UNPACKED_BYTES)
  const isOds = zip.has('content.xml') && !zip.has('[Content_Types].xml')
  if (isOds && (await isEncryptedOds(zip))) throw new ReadableError(PASSWORD_MESSAGE)
  const book = await (isOds ? openOds(zip) : openXlsx(zip))
  if (!book.sheets.length) throw new Error('no sheets found')
  return { book, isOds, readSheetCells: isOds ? readOdsSheet : readXlsxSheet }
}

async function guarded(work) {
  try {
    return await work()
  } catch (cause) {
    if (cause instanceof ReadableError) throw cause
    throw new Error(
      `This workbook could not be read. It may be damaged or incomplete. (${cause?.message || cause})`,
      {
        cause,
      },
    )
  }
}

/**
 * List the sheets without reading their cells.
 * @returns {Promise<{name:string, hidden:boolean}[]>}
 */
export function listSheets(file) {
  return guarded(async () => (await open(file)).book.sheets.map(({ name, hidden }) => ({ name, hidden })))
}

/** Regroup "1,234,567.50" as "12,34,567.50". */
export function groupAsLakh(text) {
  return text.replace(/\d{1,3}(?:,\d{3})+/, (match) => {
    const digits = match.replaceAll(',', '')
    return `${digits.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ',')},${digits.slice(-3)}`
  })
}

/** The text to print for one cell value. `numFmt` is undefined for General. */
export function displayText(value, formatted, numFmt) {
  if (value === null || value === undefined) return ''
  const text = String(formatted ?? (typeof value === 'boolean' ? String(value).toUpperCase() : value))
  if (typeof value !== 'number') return text

  // Excel shortens long General integers to 1.23457E+13, which loses digits of
  // things like account and phone numbers. A PDF cannot be widened, so print all.
  if (!numFmt && Number.isInteger(value) && Math.abs(value) < 1e15) return String(value)
  // "#,##,##0" asks for lakh/crore grouping; Excel honours it only on Indian systems.
  if (numFmt && /[#0],[#0]{2},[#0]{3}/.test(numFmt)) return groupAsLakh(text).trim()
  return text.trim()
}

function toCell({ value, formatted, style, error, missing, date }, isOds) {
  // .ods stores the text the author saw; use it as it is.
  const text = missing ? NOT_CALCULATED : displayText(value, formatted, isOds ? '@' : style.numFmt)
  if (!text && !style.fill) return null

  const isNumber = typeof value === 'number' || Boolean(date)
  let align = 'left'
  if (isNumber) align = 'right'
  if (typeof value === 'boolean' || error) align = 'center'
  if (style.align === 'left' || style.align === 'right') align = style.align
  if (style.align === 'center' || style.align === 'centerContinuous') align = 'center'

  return {
    text,
    align,
    fill: style.fill,
    missing: Boolean(missing),
    keepWhole: isNumber, // never wrap in the middle of a number
    bold: Boolean(style.bold),
    italic: Boolean(missing || style.italic),
    color: style.color,
  }
}

/** "B2:D4" -> zero-based { r0, c0, r1, c1 } */
export function parseRange(ref) {
  const m = /^\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/i.exec(ref)
  if (!m) return null
  return { r0: Number(m[2]) - 1, c0: columnIndex(m[1]), r1: Number(m[4]) - 1, c1: columnIndex(m[3]) }
}

const columnName = (index) => {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  return name
}

/**
 * Read one sheet. Row and column numbers are zero-based.
 *
 * @param {Blob} file
 * @param {string} name
 * @param {(rows:number)=>void} onRows called now and then with the rows read so far
 */
export function readSheet(file, name, onRows) {
  return guarded(async () => {
    const { book, isOds, readSheetCells } = await open(file)
    const rows = new Map()
    const notCalculated = []
    const onCell = (r, c, source) => {
      if (!(r >= 0 && r < 1048576 && c >= 0 && c < 16384)) throw new Error('a cell lies outside the sheet')
      const cell = toCell(source, isOds)
      if (!cell) return
      if (!rows.has(r)) rows.set(r, new Map())
      rows.get(r).set(c, cell)
      if (cell.missing) notCalculated.push(`${columnName(c)}${r + 1}`)
    }
    const onRow = (r) => r && r % 500 === 0 && onRows?.(r)
    const info = await readSheetCells(book, name, onCell, onRow)
    const merges = info.merges.map((m) => (typeof m === 'string' ? parseRange(m) : m)).filter(Boolean)
    return { ...info, name, rows, notCalculated, merges }
  })
}
