import { it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { textPdf, wrapLine } from './helpers.js'
it('preserves whitespace, wraps long words and paginates', async () => {
  expect(wrapLine('ab  cd', 4, (s) => s.length)).toEqual(['ab  ', 'cd'])
  expect(wrapLine('abcde', 2, (s) => s.length)).toEqual(['ab', 'cd', 'e'])
  const out = await textPdf('Hello\n'.repeat(150), {
    paper: 'Letter',
    family: 'monospace',
    margin: 15,
    size: 12,
  })
  const pdf = await PDFDocument.load(await out.arrayBuffer())
  expect(pdf.getPageCount()).toBeGreaterThan(1)
  expect(pdf.getPage(0).getWidth()).toBe(612)
})
