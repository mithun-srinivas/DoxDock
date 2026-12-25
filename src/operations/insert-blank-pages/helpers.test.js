import { it, expect } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import { insert, positions } from './helpers.js'
it('uses original indexes and matches adjacent page size and rotation', async () => {
  expect(positions(5, 'every', 2)).toEqual([2, 4])
  expect(positions(5, 'after', 3)).toEqual([3])
  expect(positions(5, 'start')).toEqual([0])
  expect(positions(5, 'end')).toEqual([5])
  expect(() => positions(3, 'every', 0)).toThrow()
  const pdf = await PDFDocument.create()
  pdf.addPage([100, 200]).setRotation(degrees(90))
  pdf.addPage([200, 400])
  const output = await insert(new Blob([await pdf.save()]), { mode: 'every', n: 1, size: 'match' })
  const pages = (await PDFDocument.load(await output.arrayBuffer())).getPages()
  expect(pages.map((p) => p.getWidth())).toEqual([100, 100, 200, 200])
  expect(pages[1].getRotation().angle).toBe(90)
})
