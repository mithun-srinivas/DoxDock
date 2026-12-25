import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { offline, open } from './offline-helpers.mjs'

test('pdf-to-tall-image works offline', async ({ page }) => {
  const external = await offline(page)
  const source = await PDFDocument.create()
  source.addPage([300, 400]).drawText('First page', { x: 30, y: 100 })
  source.addPage([400, 200]).drawText('Second page', { x: 30, y: 100 })
  const file = { name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await source.save()) }
  const main = await open(page, 'pdf-to-tall-image', file)
  await main.getByRole('button', { name: 'Create tall PNG' }).click()
  await expect(main.getByRole('img', { name: 'sample-tall.png' })).toHaveJSProperty('naturalHeight', 608)

  expect(external).toEqual([])
})
