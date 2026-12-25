import { readFile } from 'node:fs/promises'
import { SheetWriter } from '@xlsxflow/core'
import { PDFDocument } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { convertWorkbook, readableColor } from './convert.js'
import { packMask } from './glyphs.js'
import { excelToPdf } from './helpers.js'
import { layoutSheet, pageSegments, planColumns, visiblePositions, widenColumns } from './layout.js'
import {
  NOT_CALCULATED,
  displayText,
  groupAsLakh,
  listSheets,
  parseRange,
  readSheet,
} from './readWorkbook.js'
import { cleanText, createTextEngine } from './textEngine.js'

// ── Helpers ──────────────────────────────────────────────────────────────────

const fixture = async (name) =>
  new File([await readFile(new URL(`../../../e2e/fixtures/${name}`, import.meta.url))], name)

/** Build an .xlsx File from { sheetName: rows }. */
async function workbook(sheets) {
  const writer = new SheetWriter()
  for (const [name, rows] of Object.entries(sheets)) writer.addSheet(name, rows)
  return new File([await new Response(writer.write()).arrayBuffer()], 'test.xlsx')
}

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

  it('names the sheet and row of a date that no calendar has', async () => {
    const file = await workbook({
      Dates: [
        ['Day'],
        [{ value: 45000, style: { numFmt: 'yyyy-mm-dd' } }],
        [{ value: 1e20, style: { numFmt: 'yyyy-mm-dd' } }],
      ],
    })
    await expect(readSheet(file, 'Dates')).rejects.toThrow('“Dates” has a cell below row 2')
  })

  it('refuses other file types by name', async () => {
    await expect(excelToPdf(new File(['a,b'], 'data.csv'), {})).rejects.toThrow('Please choose an .xlsx')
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
    const file = await workbook({ One: [['first']], Empty: [], Two: [['second']] })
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
    const file = await workbook({ One: [['x']] })
    const size = async (options) =>
      (await PDFDocument.load((await convert(file, ['One'], options)).bytes)).getPage(0).getSize()
    expect(await size({ orientation: 'portrait' })).toEqual({ width: 595.28, height: 841.89 })
    expect(await size({ orientation: 'landscape', pageSize: 'Letter' })).toEqual({ width: 792, height: 612 })
  })

  it('keeps Hindi and ₹ as real, searchable text', async () => {
    const file = await workbook({ One: [['नमस्ते दुनिया'], ['₹ 500'], ['Café']] })
    const { bytes, notices } = await convert(file, ['One'])
    expect(notices).toEqual([])
    const [text] = await pageTexts(bytes)
    for (const expected of ['नमस्ते दुनिया', '₹ 500', 'Café']) expect(text).toContain(expected)
  })

  it('warns when no font has a character, with or without a canvas', async () => {
    const file = await workbook({ One: [['ok \u0b85']] })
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
    const { bytes, pages } = await convert(await workbook({ Big: rows }), ['Big'])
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
