import { readFile } from 'node:fs/promises'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { PDFDocument } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { convertWorkbook, readableColor } from './convert.js'
import { packMask } from './glyphs.js'
import { excelToPdf } from './helpers.js'
import { layoutSheet, pageSegments, planColumns, visiblePositions, widenColumns } from './layout.js'
import { formatText, formatValue } from './numberFormat.js'
import {
  NOT_CALCULATED,
  displayText,
  groupAsLakh,
  listSheets,
  parseRange,
  readSheet,
} from './readWorkbook.js'
import { cleanText, createTextEngine } from './textEngine.js'
import { walkXml } from './xml.js'
import { applyTint } from './xlsxReader.js'
import { openZip } from './zip.js'

// ── Helpers ──────────────────────────────────────────────────────────────────

const fixture = async (name) =>
  new File([await readFile(new URL(`../../../e2e/fixtures/${name}`, import.meta.url))], name)

const escapeXml = (text) => String(text).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`)
const zipFile = (parts, name = 'test.xlsx') =>
  new File([zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])))], name)

/**
 * Build an .xlsx File from { sheetName: rows }. A cell is a number, a text, or
 * { value, format } for a number with a number format.
 */
function workbook(sheets, { date1904 = false } = {}) {
  const formats = ['General']
  const styleOf = (format) => {
    if (!formats.includes(format)) formats.push(format)
    return formats.indexOf(format)
  }
  const cellXml = (cell) => {
    if (typeof cell === 'number') return `<c><v>${cell}</v></c>`
    if (typeof cell === 'string') return `<c t="inlineStr"><is><t>${escapeXml(cell)}</t></is></c>`
    return `<c s="${styleOf(cell.format)}"><v>${cell.value}</v></c>`
  }
  const names = Object.keys(sheets)
  const parts = {}
  names.forEach((name, i) => {
    const rows = sheets[name].map((row) => `<row>${row.map(cellXml).join('')}</row>`).join('')
    parts[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet><sheetData>${rows}</sheetData></worksheet>`
  })
  const list = (make) => names.map((name, i) => make(name, i + 1)).join('')
  parts['xl/workbook.xml'] =
    `<workbook><workbookPr date1904="${Number(date1904)}"/><sheets>` +
    `${list((name, n) => `<sheet name="${escapeXml(name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`
  parts['xl/_rels/workbook.xml.rels'] =
    `<Relationships>${list((_, n) => `<Relationship Id="rId${n}" Type="x/worksheet" Target="worksheets/sheet${n}.xml"/>`)}` +
    '<Relationship Id="s" Type="x/styles" Target="styles.xml"/></Relationships>'
  parts['xl/styles.xml'] =
    `<styleSheet><numFmts>${formats.map((f, i) => `<numFmt numFmtId="${200 + i}" formatCode="${escapeXml(f)}"/>`).join('')}</numFmts>` +
    `<cellXfs>${formats.map((_, i) => `<xf numFmtId="${200 + i}"/>`).join('')}</cellXfs></styleSheet>`
  return zipFile(parts)
}

/** An .ods File with the given XML inside its one sheet. */
const odsFile = (rows, before = '') =>
  zipFile(
    {
      mimetype: 'application/vnd.oasis.opendocument.spreadsheet',
      'content.xml': `<office:document-content><office:body><office:spreadsheet>${before}<table:table table:name="S">${rows}</table:table></office:spreadsheet></office:body></office:document-content>`,
    },
    'test.ods',
  )

const texts = (sheet) =>
  [...sheet.rows].map(([r, cells]) => [r, ...[...cells].map(([c, { text }]) => `${c}:${text}`)])

const convert = (file, sheets, options = {}, painter = fakePainter) =>
  convertWorkbook(file, { sheets, ...options }, undefined, painter)

/** Text of each page, as a PDF viewer would copy it. */
async function pageTexts(bytes) {
  const pdf = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise
  const pages = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const { items } = await (await pdf.getPage(i)).getTextContent()
    pages.push(
      items
        .map((item) => item.str + (item.hasEOL ? ' ' : ''))
        .join('')
        .replace(/\s+/g, ' '),
    )
  }
  await pdf.loadingTask.destroy()
  return pages
}

// Stands in for the canvas: every character is a solid 4 x 4 square, except the
// ones listed as missing.
const fakePainter = (text) => {
  const missing = [...text].filter((ch) => ch === '\u0b85')
  if (missing.length) return { missing }
  return {
    missing,
    advance: 0.5 * text.length,
    box: { x: 0, y: 0, width: 0.5, height: 0.5 },
    width: 4,
    height: 4,
    mask: new Uint8Array([0xf0, 0xf0, 0xf0, 0xf0]),
  }
}

// One em per character keeps the layout arithmetic readable.
const fakeText = {
  width: (line) => line.length,
  wrap: (text, _style, max) => text.match(new RegExp(`.{1,${Math.max(1, Math.floor(max))}}`, 'gs')) || [''],
}

const cell = (text, extra = {}) => ({ text, align: 'left', ...extra })
const sheetOf = (rows, extra = {}) => ({
  name: 'S',
  rows: new Map(rows.map((cells, r) => [r, new Map(cells.map((c, i) => [i, cell(String(c))]))])),
  merges: [],
  hiddenRows: new Set(),
  hiddenCols: new Set(),
  frozenRows: 0,
  hasStyles: true,
  notCalculated: [],
  ...extra,
})
const body = { width: 700, height: 400 }
const layoutOf = (sheet, opts = {}) =>
  layoutSheet(sheet, body, { scale: 100, headerRows: 'auto', ...opts }, fakeText)

/** The lines printed on each page, header included. */
const printed = (layout) =>
  [...pageSegments(layout)].map(({ segments }) =>
    segments.flatMap(({ box, from, to }) => box.lines.slice(from, to)),
  )

// ── Cell text ────────────────────────────────────────────────────────────────

describe('cell text', () => {
  it.each([
    ['1,234,567.50', '12,34,567.50'],
    ['-₹ 12,345,678', '-₹ 1,23,45,678'],
    ['1,234', '1,234'],
    ['123,456', '1,23,456'],
    ['999', '999'],
  ])('groups %s in lakhs as %s', (western, indian) => {
    expect(groupAsLakh(western)).toBe(indian)
  })

  it('uses lakh grouping only when the number format asks for it', () => {
    expect(displayText(1234567, '1,234,567', '#,##,##0')).toBe('12,34,567')
    expect(displayText(1234567, '1,234,567', '#,##0')).toBe('1,234,567')
  })

  it('prints every digit of long whole numbers in General format', () => {
    expect(displayText(919876543210, '9.19877E+11', undefined)).toBe('919876543210')
    expect(displayText(919876543210, '9.20E+11', '0.00E+00')).toBe('9.20E+11')
  })

  it('cleans characters that have nothing to draw but keeps joiners', () => {
    expect(cleanText('a\r\nb\tc\u200b\u0007')).toBe('a\nb    c')
    expect(cleanText('क्\u200dष')).toBe('क्\u200dष')
    expect(cleanText('Cafe\u0301')).toBe('Café')
  })

  it('parses merged ranges', () => {
    expect(parseRange('B2:AA10')).toEqual({ r0: 1, c0: 1, r1: 9, c1: 26 })
    expect(parseRange('nonsense')).toBeNull()
  })
})

// ── Reading files ────────────────────────────────────────────────────────────

describe('reading a workbook', () => {
  it.each(['spreadsheet-sample.xlsx', 'spreadsheet-sample.ods'])('lists the sheets of %s', async (name) => {
    const sheets = await listSheets(await fixture(name))
    expect(sheets.map((s) => s.name)).toEqual(['Sales', 'Wide', 'Totals', 'Blank', 'Hidden notes'])
    expect(sheets.filter((s) => s.hidden).map((s) => s.name)).toEqual(['Hidden notes'])
  })

  it('reads formatted values and cell styles', async () => {
    const sheet = await readSheet(await fixture('spreadsheet-sample.xlsx'), 'Sales')
    const row = [...sheet.rows.get(2).values()].map((c) => c.text)
    expect(row).toEqual(['1001', '01-Jan-2026', 'Asha Traders', '₹ 1,25,000.50', '0.0%'])
    expect(sheet.rows.get(1).get(0)).toMatchObject({ bold: true, color: 'ffffff', fill: '1f4e78' })
    expect(sheet.rows.get(2).get(1)).toMatchObject({ align: 'right', keepWhole: true })
    expect(sheet.merges).toEqual([{ r0: 0, c0: 0, r1: 0, c1: 5 }])
    expect(sheet.frozenRows).toBe(2)
  })

  it('reads the same values from an .ods file', async () => {
    const sheet = await readSheet(await fixture('spreadsheet-sample.ods'), 'Sales')
    const row = [...sheet.rows.get(3).values()].map((c) => c.text)
    expect(row).toEqual(expect.arrayContaining(['1002', '02-Jan-2026', 'नमस्ते स्टोर', '2.5%']))
    expect(sheet.hasStyles).toBe(false)
  })

  it('never turns a formula without a saved result into a number', async () => {
    const sheet = await readSheet(await fixture('spreadsheet-sample.xlsx'), 'Totals')
    expect(sheet.rows.get(1).get(1).text).toBe('42')
    expect(sheet.rows.get(2).get(1)).toMatchObject({ text: NOT_CALCULATED, missing: true })
    expect(sheet.notCalculated).toEqual(['B3'])
  })

  it('explains why a file cannot be opened', async () => {
    const good = new Uint8Array(await (await fixture('spreadsheet-sample.xlsx')).arrayBuffer())
    const open = (bytes) => listSheets(new File([bytes], 'x.xlsx'))
    await expect(open(new Uint8Array())).rejects.toThrow('empty (0 bytes)')
    await expect(open(new TextEncoder().encode('a,b,c\n1,2,3'))).rejects.toThrow('does not look like')
    await expect(open(good.slice(0, good.length / 2))).rejects.toThrow('may be damaged')
  })

  it.each(['spreadsheet-locked.xlsx', 'spreadsheet-locked.ods'])(
    'says that %s has a password',
    async (name) => {
      await expect(listSheets(await fixture(name))).rejects.toThrow('protected with a password')
    },
  )

  it('shows a date that no calendar has like Excel does', async () => {
    const format = 'yyyy-mm-dd'
    const file = workbook({
      Dates: [[{ value: 45000, format }], [{ value: 1e20, format }], [{ value: -1, format }], ['after']],
    })
    const sheet = await readSheet(file, 'Dates')
    expect(texts(sheet).map((row) => row[1])).toEqual(['0:2023-03-15', '0:######', '0:######', '0:after'])
  })

  it('counts days from 1904 when the workbook says so', async () => {
    const file = workbook({ S: [[{ value: 0, format: 'd mmm yyyy' }]] }, { date1904: true })
    expect(texts(await readSheet(file, 'S'))).toEqual([[0, '0:1 Jan 1904']])
  })

  it('names an old .xls file', async () => {
    const xls = new Uint8Array(600)
    xls.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    await expect(listSheets(new File([xls], 'old.xls'))).rejects.toThrow('Excel 97-2003')
  })

  it('reads repeated cells, comments, covered cells and values without text from .ods', async () => {
    const file = odsFile(
      `<table:table-row table:number-rows-repeated="2">
         <table:table-cell table:number-columns-repeated="2" office:value-type="float" office:value="5"><text:p>5.0</text:p></table:table-cell>
         <table:table-cell office:value-type="float" office:value="7"/>
       </table:table-row>
       <table:table-row>
         <table:table-cell table:number-columns-spanned="2"><office:annotation><text:p>note</text:p></office:annotation><text:p>a<text:s text:c="2"/>b</text:p><text:p>c &amp; d</text:p></table:table-cell>
         <table:covered-table-cell><text:p>under</text:p></table:covered-table-cell>
       </table:table-row>
       <table:table-row table:number-rows-repeated="1048573"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>`,
      '<table:dde-links><table:table><table:table-row/></table:table></table:dde-links>',
    )
    expect(await listSheets(file)).toEqual([{ name: 'S', hidden: false }])
    const sheet = await readSheet(file, 'S')
    expect(texts(sheet)).toEqual([
      [0, '0:5.0', '1:5.0', '2:7'],
      [1, '0:5.0', '1:5.0', '2:7'],
      [2, '0:a  b\nc & d'],
    ])
    expect(sheet.merges).toEqual([{ r0: 2, c0: 0, r1: 2, c1: 1 }])
  })

  it('keeps a value hidden when its .ods number format hides it', async () => {
    const zero = 'office:value-type="float" office:value="0"'
    const file = odsFile(
      `<table:table-row><table:table-cell ${zero}><text:p/></table:table-cell><table:table-cell ${zero}/></table:table-row>`,
    )
    expect(texts(await readSheet(file, 'S'))).toEqual([[0, '1:0']])
  })

  it('refuses a cell outside the sheet', async () => {
    const parts = unzipSync(new Uint8Array(await workbook({ S: [[1]] }).arrayBuffer()))
    parts['xl/worksheets/sheet1.xml'] = strToU8(
      '<worksheet><row r="9999999"><c><v>1</v></c></row></worksheet>',
    )
    const file = new File([zipSync(parts)], 'x.xlsx')
    await expect(readSheet(file, 'S')).rejects.toThrow('outside the sheet')
  })

  it('refuses other file types by name', async () => {
    await expect(excelToPdf(new File(['a,b'], 'data.csv'), {})).rejects.toThrow('Please choose an .xlsx')
  })
})

describe('opening the zip', () => {
  const parts = { 'a.xml': '<a>one</a>', 'dir/B.xml': '<b/>' }

  it('finds parts whatever the case or leading slash', async () => {
    const zip = await openZip(zipFile(parts), 1000)
    expect(await zip.text('a.xml')).toBe('<a>one</a>')
    expect(await zip.text('/dir/b.xml')).toBe('<b/>')
    expect(zip.has('c.xml')).toBe(false)
  })

  it('stops at the size limit even if the file claims to be small', async () => {
    const bytes = zipSync({ 'a.xml': new Uint8Array(5_000_000) })
    const directory = bytes.findLastIndex(
      (_, i) => new DataView(bytes.buffer).getUint32(Math.min(i, bytes.length - 4), true) === 0x02014b50,
    )
    new DataView(bytes.buffer).setUint32(directory + 24, 10, true)
    const zip = await openZip(new File([bytes], 'x.zip'), 1_000_000)
    await expect(zip.text('a.xml')).rejects.toThrow('too large to unpack')
  })

  it('notices changed content', async () => {
    const bytes = zipSync({ 'a.xml': strToU8('<v>100</v>') }, { level: 0 })
    bytes[bytes.indexOf(49)] = 57 // 100 becomes 900
    const zip = await openZip(new File([bytes], 'x.zip'), 1000)
    await expect(zip.text('a.xml')).rejects.toThrow('damaged')
  })
})

describe('reading XML', () => {
  const walk = (source) => {
    const seen = []
    walkXml(source, {
      open: (name, attrs) => seen.push([name, attrs]),
      text: (value) => seen.push(value),
      close: (name) => seen.push(`/${name}`),
    })
    return seen
  }

  it('reads prefixes, quotes, entities, comments and CDATA', () => {
    expect(
      walk(
        `<?xml version="1.0"?><x:a b='1 > 0' c="&quot;&#x20B9;"><!-- <no/> -->t &amp;<![CDATA[<raw>]]><d/></x:a>`,
      ),
    ).toEqual([['a', { b: '1 > 0', c: '"₹' }], 't &', '<raw>', ['d', {}], '/d', '/a'])
  })

  it('refuses a part that was cut off', () => {
    expect(() => walk('<a><b>1</b>')).toThrow('<a> is not closed')
    expect(() => walk('<a><b></a>')).toThrow('unexpected </a>')
  })
})

// Expected texts are what Excel shows.
describe('number formats', () => {
  const crores = '[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;##,##0'
  it.each([
    [1234.5, '0', '1235'],
    [1.005, '0.00', '1.01'],
    [-1234.567, '#,##0.00', '-1,234.57'],
    [-1234.5, '#,##0.00_);(#,##0.00)', '(1,234.50)'],
    [0, '0.00;-0.00;"-"', '-'],
    [0.256, '0.0%', '25.6%'],
    [1234567, '0.0,,"M"', '1.2M'],
    [123456, '0.00E+00', '1.23E+05'],
    [9.995, '0.00E+00', '1.00E+01'],
    [2.25, '# ?/?', '2 1/4'],
    [42, '00000', '00042'],
    [123456789, '000-00-0000', '123-45-6789'],
    [5, '[$₹-4009] #,##0.00', '₹ 5.00'],
    [123456789, crores, '12,34,56,789'],
    [1234567, crores, '12,34,567'],
    [-5000, crores, '-5,000'],
    [50, '[<100]"low";"high"', 'low'],
    [3, '0 "kg"', '3 kg'],
    [1234.5678, 'General', '1234.5678'],
    [0.1 + 0.2, undefined, '0.3'],
    [0.00001, undefined, '1E-05'],
    [123456789012, undefined, '1.23457E+11'],
  ])('shows %s in %s as %s', (value, format, expected) => {
    expect(formatValue(value, format).trim()).toBe(expected)
  })

  it.each([
    [46023, 'dd-mmm-yyyy', '01-Jan-2026'],
    [46023, 'dddd, d mmmm yy', 'Thursday, 1 January 26'],
    [46023.75, 'dd/mm/yyyy hh:mm', '01/01/2026 18:00'],
    [0.5, 'h:mm AM/PM', '12:00 PM'],
    [1.5, '[h]:mm:ss', '36:00:00'],
    [0.000011574, 'mm:ss.0', '00:01.0'],
    [0.99999999, 'd h:mm:ss', '1 0:00:00'],
    [60, 'd/m/yyyy', '29/2/1900'],
    [59, 'd/m/yyyy', '28/2/1900'],
    [61, 'd/m/yyyy', '1/3/1900'],
  ])('shows day %s in %s as %s', (value, format, expected) => {
    expect(formatValue(value, format)).toBe(expected)
  })

  it('uses the text section for text', () => {
    expect(formatText('Asha', '0;0;0;"Dear "@')).toBe('Dear Asha')
    expect(formatText('Asha', '0.00')).toBe('Asha')
    expect(formatText('Asha', ';;;')).toBe('')
  })

  it('makes theme colours lighter and darker', () => {
    expect(applyTint('4f81bd', -0.25)).toBe('376092')
    expect(applyTint('4f81bd', 0.4)).toBe('95b3d7')
    expect(applyTint('000000', 0.5)).toBe('808080')
  })
})

// ── Layout ───────────────────────────────────────────────────────────────────

describe('column planning', () => {
  it('shrinks wide sheets to the page width but not below the readable limit', () => {
    expect(planColumns([100, 100], 400, 'fit')).toMatchObject({ scale: 1, bands: [{ from: 0, to: 2 }] })
    expect(planColumns([400, 400], 400, 'fit')).toMatchObject({ scale: 0.5, bands: [{ from: 0, to: 2 }] })
    const wide = planColumns(Array(50).fill(100), 400, 'fit')
    expect(wide.scale).toBeCloseTo(4 / 9)
    expect(wide.bands.length).toBeGreaterThan(1)
  })

  it('gives spare page width to the columns that would wrap', () => {
    expect(widenColumns([10, 20, 20], [10, 25, 90], 100)).toEqual([10, 25, 65])
    expect(widenColumns([10, 20], [10, 30], 100)).toEqual([10, 30]) // no wider than the text
    expect(widenColumns([60, 60], [60, 90], 100)).toEqual([60, 60]) // nothing to share
  })

  it('continues the columns on more pages at a fixed scale, without losing any', () => {
    const { bands } = planColumns([300, 300, 300, 900, 10], 700, '100')
    expect(bands.map((b) => [b.from, b.to])).toEqual([
      [0, 2],
      [2, 3],
      [3, 4],
      [4, 5],
    ])
  })
})

describe('sheet layout', () => {
  it('returns null for a sheet without content', () => {
    expect(layoutOf(sheetOf([]))).toBeNull()
    expect(layoutOf(sheetOf([[' ']]))).toBeNull()
  })

  it('prints every row once and repeats the header row on each page', () => {
    const rows = [['Head'], ...Array.from({ length: 100 }, (_, i) => [`r${i}`])]
    const pages = printed(layoutOf(sheetOf(rows)))
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) expect(page[0]).toBe('Head')
    expect(pages.flatMap((p) => p.slice(1))).toEqual(rows.slice(1).flat())
  })

  it('repeats the frozen rows, a chosen number of rows, or none', () => {
    const rows = Array.from({ length: 100 }, (_, i) => [`r${i}`])
    expect(printed(layoutOf(sheetOf(rows, { frozenRows: 2 })))[1].slice(0, 2)).toEqual(['r0', 'r1'])
    expect(printed(layoutOf(sheetOf(rows), { headerRows: '3' }))[1].slice(0, 3)).toEqual(['r0', 'r1', 'r2'])
    const none = printed(layoutOf(sheetOf(rows), { headerRows: '0' }))
    expect(none.flat()).toEqual(rows.flat())
  })

  it('cuts a cell taller than a page without losing text', () => {
    const long = Array.from({ length: 9000 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('')
    const pages = printed(layoutOf(sheetOf([['Head'], [long], ['end']])))
    expect(pages.length).toBeGreaterThan(2)
    expect(
      pages
        .flat()
        .filter((line) => line !== 'Head' && line !== 'end')
        .join(''),
    ).toBe(long)
    expect(pages.at(-1).at(-1)).toBe('end')
  })

  it('draws a merged area as one box and keeps it on one page', () => {
    const rows = Array.from({ length: 60 }, (_, i) => [`a${i}`, `b${i}`])
    const first = layoutOf(sheetOf(rows), { headerRows: '0' }).pages[0].strips.length
    const at = first - 1 // would straddle the first page break
    rows[at + 1][0] = ''
    const layout = layoutOf(sheetOf(rows, { merges: [{ r0: at, c0: 0, r1: at + 1, c1: 0 }] }), {
      headerRows: '0',
    })
    expect(layout.pages[0].strips).toHaveLength(first - 1)
    const found = [...pageSegments(layout)][1].segments.find((s) => s.box.text === `a${at}`)
    expect(found.height).toBeCloseTo(layout.pages[1].strips[0].height * 2)
    expect(found).toMatchObject({ from: 0, to: 1 })
  })

  it('leaves out hidden rows and columns and says so', () => {
    const layout = layoutOf(
      sheetOf(
        [
          ['a', 'secret', 'c'],
          ['hidden', 'x', 'y'],
          ['d', 'e', 'f'],
        ],
        { hiddenRows: new Set([1]), hiddenCols: new Set([1]) },
      ),
    )
    expect(printed(layout).flat()).toEqual(['a', 'c', 'd', 'f'])
    expect(layout).toMatchObject({ hiddenRows: 1, hiddenCols: 1 })
  })

  it('shortens only long runs of blank rows', () => {
    const none = new Set()
    expect(visiblePositions(0, 4, none, new Set([0, 4])).list).toEqual([0, 1, 2, 3, 4])
    const far = visiblePositions(0, 1048575, none, new Set([0, 1048575]))
    expect(far).toMatchObject({ list: [0, 1, 1048575], shrunk: true })
  })
})

// ── Whole conversion ─────────────────────────────────────────────────────────

describe('converting to PDF', () => {
  it('starts each sheet on a new page and skips empty ones', async () => {
    const file = workbook({ One: [['first']], Empty: [], Two: [['second']] })
    const { bytes, pages, notices } = await convert(file, ['One', 'Empty', 'Two'])
    expect(pages).toBe(2)
    const texts = await pageTexts(bytes)
    expect(texts[0]).toContain('first')
    expect(texts[1]).toContain('second')
    expect(notices.join()).toContain('Skipped “Empty”')
  })

  it('converts only the selected sheets', async () => {
    const { bytes } = await convert(await fixture('spreadsheet-sample.xlsx'), ['Hidden notes'])
    expect(await pageTexts(bytes)).toEqual([expect.stringContaining('only if selected')])
  })

  it('uses the chosen orientation and page size', async () => {
    const file = workbook({ One: [['x']] })
    const size = async (options) =>
      (await PDFDocument.load((await convert(file, ['One'], options)).bytes)).getPage(0).getSize()
    expect(await size({ orientation: 'portrait' })).toEqual({ width: 595.28, height: 841.89 })
    expect(await size({ orientation: 'landscape', pageSize: 'Letter' })).toEqual({ width: 792, height: 612 })
  })

  it('keeps Hindi and ₹ as real, searchable text', async () => {
    const file = workbook({ One: [['नमस्ते दुनिया'], ['₹ 500'], ['Café']] })
    const { bytes, notices } = await convert(file, ['One'])
    expect(notices).toEqual([])
    const [text] = await pageTexts(bytes)
    for (const expected of ['नमस्ते दुनिया', '₹ 500', 'Café']) expect(text).toContain(expected)
  })

  it('warns when no font has a character, with or without a canvas', async () => {
    const file = workbook({ One: [['ok \u0b85']] })
    for (const painter of [fakePainter, null]) {
      const { bytes, notices } = await convert(file, ['One'], {}, painter)
      expect(notices.join()).toContain('(U+0B85)')
      expect((await pageTexts(bytes))[0]).toContain('ok \u0b85')
    }
  })

  it('reports formulas without a saved result', async () => {
    const { bytes, notices } = await convert(await fixture('spreadsheet-sample.xlsx'), ['Totals'])
    expect((await pageTexts(bytes))[0]).toContain(NOT_CALCULATED)
    expect(notices.join()).toContain('Totals!B3')
  })

  it('fails clearly when there is nothing to print', async () => {
    const file = await fixture('spreadsheet-sample.xlsx')
    await expect(convert(file, [])).rejects.toThrow('Select at least one sheet')
    await expect(convert(file, ['Blank'])).rejects.toThrow('nothing to print')
  })

  it('converts 10,000 rows without dropping any', async () => {
    const rows = [['Id', 'Name'], ...Array.from({ length: 10000 }, (_, i) => [i, `Item ${i}`])]
    const { bytes, pages } = await convert(workbook({ Big: rows }), ['Big'])
    const text = (await pageTexts(bytes)).join(' ')
    expect(pages).toBeGreaterThan(200)
    expect(new Set(text.match(/Item \d+/g)).size).toBe(10000)
  }, 60000)
})

// ── Drawing ──────────────────────────────────────────────────────────────────

describe('drawing helpers', () => {
  it('wraps text without losing characters', async () => {
    const text = await createTextEngine(await PDFDocument.create(), fakePainter)
    const source = 'The quick brown fox and averyverylongwordwithoutanyspaces नमस्ते'
    const lines = text.wrap(source, {}, 6)
    expect(lines.length).toBeGreaterThan(4)
    for (const line of lines) expect(text.width(line, {})).toBeLessThanOrEqual(6)
    expect(lines.join('').replaceAll(' ', '')).toBe(source.replaceAll(' ', ''))
  })

  it('never prints text in a colour that cannot be seen', () => {
    expect(readableColor('ffffff', undefined)).toBe('000000')
    expect(readableColor('ffffff', '1f4e78')).toBe('ffffff')
    expect(readableColor('111111', '000000')).toBe('ffffff')
    expect(readableColor('c00000', undefined)).toBe('c00000')
  })

  it('packs an alpha channel into one bit per pixel', () => {
    const alpha = new Uint8Array(20).fill(255, 0, 10)
    expect([...packMask(alpha, 10, 2)]).toEqual([0xff, 0xc0, 0, 0])
  })
})
