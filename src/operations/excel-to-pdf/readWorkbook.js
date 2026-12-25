import {
  CfbReader,
  SheetReader,
  ZipRandomAccessParser,
  colLetter,
  createBlobReader,
  isCfb,
} from '@xlsxflow/core'

// Reads .xlsx / .ods into plain, already formatted cells. No layout here.

/** Printed in place of a formula result that the file does not contain. */
export const NOT_CALCULATED = '[not calculated]'

// Parts held in memory (shared strings, styles) may not unpack past this size.
const MAX_UNPACKED_BYTES = 512 * 1024 * 1024

const PASSWORD_MESSAGE =
  'This workbook is protected with a password, so it cannot be read. Open it in Excel or LibreOffice, save a copy without the password, and try again.'

/** The first entry of an OpenDocument zip is its MIME type, stored uncompressed. */
const isOpenDocument = async (file) => (await file.slice(0, 100).text()).includes('opendocument.spreadsheet')

/** An encrypted .ods is still a zip; only its manifest says that the parts are encrypted. */
async function isEncryptedOds(file) {
  const zip = new ZipRandomAccessParser(createBlobReader(file))
  await zip.parseCentralDirectory()
  if (!zip.has('META-INF/manifest.xml')) return false
  const manifest = await new Response(await zip.extractStream('META-INF/manifest.xml')).text()
  return manifest.includes('encryption-data')
}

/** A clear reason why the file cannot be opened, or null when it looks like a workbook. */
async function rejectReason(file) {
  if (!file?.size) return 'This file is empty (0 bytes).'

  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  if (isCfb(head)) {
    // Both old .xls files and encrypted .xlsx files are OLE compound files.
    const cfb = new CfbReader(new Uint8Array(await file.arrayBuffer()))
    return cfb.has('EncryptedPackage')
      ? PASSWORD_MESSAGE
      : 'This is an old Excel 97-2003 (.xls) workbook. Save it as .xlsx in Excel or LibreOffice and try again.'
  }
  if (head[0] !== 0x50 || head[1] !== 0x4b) {
    return 'This does not look like an .xlsx or .ods workbook, whatever its file name says.'
  }
  if ((await isOpenDocument(file)) && (await isEncryptedOds(file))) return PASSWORD_MESSAGE
  return null
}

/** An error whose message is already meant for the person using the tool. */
class ReadableError extends Error {}

async function guarded(file, work) {
  let reason
  try {
    reason = await rejectReason(file)
    if (!reason) return await work(createBlobReader(file))
  } catch (cause) {
    if (cause instanceof ReadableError) throw cause
    reason = /password|encrypt/i.test(cause?.message)
      ? PASSWORD_MESSAGE
      : `This workbook could not be read. It may be damaged or incomplete. (${cause?.message || cause})`
    throw new Error(reason, { cause })
  }
  throw new Error(reason)
}

/**
 * List the sheets without reading their cells.
 * @returns {Promise<{name:string, hidden:boolean}[]>}
 */
export function listSheets(file) {
  return guarded(file, async (reader) => {
    const { sheets } = await new SheetReader().readWorkbook(reader, {
      maxUncompressedBytes: MAX_UNPACKED_BYTES,
    })
    if (!sheets.length) throw new Error('no sheets found')
    return sheets.map(({ name, state }) => ({ name, hidden: state !== 'visible' }))
  })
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

const hex = (argb) => (/^[0-9a-f]{6,8}$/i.test(argb || '') ? argb.slice(-6).toLowerCase() : undefined)

function toCell(row, index) {
  const value = row.cells[index]
  const style = row.styles?.[index]
  const missing = (value === null || value === undefined) && Boolean(row.formulas?.[index])
  const text = missing
    ? NOT_CALCULATED
    : displayText(value, row.formatted?.[index], row.keepText ? '@' : style?.numFmt)
  const fill = style?.fill?.type === 'solid' ? hex(style.fill.fgColor) : undefined
  if (!text && !fill) return null

  // Dates arrive as ISO strings; their formatted text differs from the value.
  const isDate = typeof value === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) && text !== value
  const horizontal = style?.alignment?.horizontal
  let align = 'left'
  if (typeof value === 'number' || isDate) align = 'right'
  if (typeof value === 'boolean' || row.errors?.[index]) align = 'center'
  if (horizontal === 'left' || horizontal === 'right') align = horizontal
  if (horizontal === 'center' || horizontal === 'centerContinuous') align = 'center'

  return {
    text,
    align,
    fill,
    missing,
    keepWhole: typeof value === 'number' || isDate, // never wrap in the middle of a number
    bold: Boolean(style?.font?.bold),
    italic: missing || Boolean(style?.font?.italic),
    color: hex(style?.font?.color),
  }
}

/** "B2:D4" -> zero-based { r0, c0, r1, c1 } */
export function parseRange(ref) {
  const m = /^\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/i.exec(ref)
  if (!m) return null
  const col = (letters) => [...letters.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
  return { r0: Number(m[2]) - 1, c0: col(m[1]), r1: Number(m[4]) - 1, c1: col(m[3]) }
}

/**
 * Read one sheet. Row and column numbers are zero-based.
 *
 * @param {Blob} file
 * @param {string} name
 * @param {(rows:number)=>void} onRows called now and then with the rows read so far
 */
export function readSheet(file, name, onRows) {
  return guarded(file, async (reader) => {
    const result = await new SheetReader().parse(reader, {
      sheetName: name,
      maxUncompressedBytes: MAX_UNPACKED_BYTES,
      formulas: true,
      styles: true,
      errors: true,
      formatted: true,
    })
    const isOds = await isOpenDocument(file)

    const rows = new Map()
    const notCalculated = []
    let lastRow = 0
    try {
      for await (const row of result) {
        lastRow = row.rowNumber
        const cells = new Map()
        row.keepText = isOds // .ods stores the text the author saw; use it as it is
        const count = Math.max(row.cells.length, row.formulas?.length || 0)
        for (let c = 0; c < count; c++) {
          const cell = toCell(row, c)
          if (!cell) continue
          cells.set(c, cell)
          if (cell.missing) notCalculated.push(`${colLetter(c)}${row.rowNumber}`)
        }
        if (cells.size) rows.set(row.rowNumber - 1, cells)
        if (row.rowNumber % 500 === 0) onRows?.(row.rowNumber)
      }
    } catch (cause) {
      if (!(cause instanceof RangeError && /time value/i.test(cause.message))) throw cause
      // The reader stops at a number that no calendar date can stand for.
      throw new ReadableError(
        `“${name}” has a cell ${lastRow ? `below row ${lastRow}` : 'near the top'} that is formatted as a date, but its number is too large to be one (Excel shows ###### there). Correct that cell, or leave this sheet out, and try again.`,
        { cause },
      )
    }

    const meta = await result.getMetadata()
    return {
      name,
      rows,
      notCalculated,
      merges: meta.mergedCells.map(parseRange).filter(Boolean),
      hiddenRows: new Set(meta.hiddenRows.map((n) => n - 1)),
      hiddenCols: new Set(meta.hiddenCols.map((n) => n - 1)),
      frozenRows: meta.freezePanes?.row || 0,
      hasStyles: !isOds,
    }
  })
}
