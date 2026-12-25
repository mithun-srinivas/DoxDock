import { it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { layout, margins } from './helpers.js'
it('uses physical units and preserves blank pages', async () => {
  expect(layout(288, 288, 0, { margin: 1, unit: 'in' })).toEqual({ x: 72, y: 72, width: 144, height: 144 })
  expect(layout(288, 288, 90, { separate: true, unit: 'in', left: 1, right: 0, top: 0, bottom: 0 }).y).toBe(
    72,
  )
  expect(() => layout(50, 50, 0, { margin: 12, unit: 'mm' })).toThrow()
  const pdf = await PDFDocument.create()
  pdf.addPage().drawText('Hello')
  pdf.addPage()
  const result = await margins(new Blob([await pdf.save()]), { margin: 12, unit: 'mm' })
  expect((await PDFDocument.load(await result.arrayBuffer())).getPageCount()).toBe(2)
})
