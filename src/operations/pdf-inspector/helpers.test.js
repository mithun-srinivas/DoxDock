import { it, expect } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import { inspect } from './helpers.js'
it('reads rotation, metadata and fonts without overwriting the producer', async () => {
  const pdf = await PDFDocument.create()
  pdf.setProducer('Original')
  const page = pdf.addPage([300, 500])
  page.setRotation(degrees(90))
  page.drawText('Hello')
  const data = await inspect(new Blob([await pdf.save()]))
  expect(Object.fromEntries(data.summary)).toMatchObject({
    Producer: 'Original',
    Encryption: 'None',
    Pages: 1,
    Fonts: expect.stringContaining('Helvetica'),
  })
  expect(data.pages[0][1]).toContain('500 × 300 pt · Landscape')
})
