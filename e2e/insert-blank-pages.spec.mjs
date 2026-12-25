import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { offline, open, download } from './offline-helpers.mjs'

test('insert-blank-pages works offline', async ({ page }) => {
  const external = await offline(page)
  const source = await PDFDocument.create()
  source.addPage([300, 400]).drawText('First page', { x: 30, y: 100 })
  source.addPage([400, 200]).drawText('Second page', { x: 30, y: 100 })
  const file = { name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }
  const main = await open(page, 'insert-blank-pages', file)
  await main.getByRole('button', { name: 'Insert blank pages' }).click()
  const pdf = await PDFDocument.load(await download(page, /Download PDF/))
  expect(pdf.getPages().map((p) => p.getWidth())).toEqual([300, 400, 400])

  expect(external).toEqual([])
})
