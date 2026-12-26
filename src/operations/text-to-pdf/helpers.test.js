import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { normalizeText, wrapLine, textToPdf } from './helpers.js'

const length = (s) => s.length
const load = async (blob) => PDFDocument.load(await blob.arrayBuffer())

describe('normalizeText', () => {
  it('normalises line endings, tabs and the BOM', () => {
    expect(normalizeText('\uFEFFa\r\nb\rc\td')).toBe('a\nb\nc    d')
  })

  it('keeps accented letters and curly quotes', () => {
    expect(normalizeText('café “ok” €5')).toBe('café “ok” €5')
  })

  it('rejects characters the fonts cannot draw', () => {
    expect(() => normalizeText('नमस्ते')).toThrow('not supported')
    expect(() => normalizeText('hi 🙂')).toThrow('🙂')
  })
})

describe('wrapLine', () => {
  it('wraps at spaces and keeps indentation and blank lines', () => {
    expect(wrapLine('hello big world', 9, length)).toEqual(['hello big', 'world'])
    expect(wrapLine('  indented', 20, length)).toEqual(['  indented'])
    expect(wrapLine('', 10, length)).toEqual([''])
  })

  it('splits words longer than a line', () => {
    expect(wrapLine('abcdefgh', 3, length)).toEqual(['abc', 'def', 'gh'])
  })
})

describe('textToPdf', () => {
  it('paginates long text on the chosen page size', async () => {
    const doc = await load(textToPdf('line\n'.repeat(300), { size: 'letter' }))
    expect(doc.getPageCount()).toBeGreaterThan(1)
    expect(Math.round(doc.getPage(0).getWidth())).toBe(612)
  })

  it('rejects empty text and invalid settings', () => {
    expect(() => textToPdf('  \n ')).toThrow('no text')
    expect(() => textToPdf('a', { margin: 90 })).toThrow('Margin')
    expect(() => textToPdf('a', { fontSize: 2 })).toThrow('Font size')
  })
})
