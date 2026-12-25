import { test, expect } from '@playwright/test'
import { offline, open, download } from './offline-helpers.mjs'

test('barcode-generator works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'barcode-generator')
  await main.getByLabel('Barcode text').fill('ABC123')
  await main.getByRole('button', { name: 'Generate barcode' }).click()
  expect((await download(page, /Download SVG/)).toString()).toContain('ABC123')
  await main.getByRole('combobox').selectOption('EAN13')
  await main.getByLabel('12 or 13 digits').fill('400638133393')
  await main.getByRole('button', { name: 'Generate barcode' }).click()
  expect((await download(page, /Download PNG/)).readUInt32BE(0)).toBe(0x89504e47)

  expect(external).toEqual([])
})
