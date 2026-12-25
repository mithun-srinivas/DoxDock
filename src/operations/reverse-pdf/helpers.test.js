import { it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { reverse } from './helpers.js'
it('reverses all pages and preserves dimensions', async () => {
  const pdf = await PDFDocument.create()
  for (const width of [100, 200, 300]) pdf.addPage([width, 400])
  const blob = await reverse(new Blob([await pdf.save()]))
  const output = await PDFDocument.load(await blob.arrayBuffer())
  expect(output.getPages().map((p) => p.getWidth())).toEqual([300, 200, 100])
})
