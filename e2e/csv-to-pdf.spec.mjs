import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

test('CSV to PDF converts ₹ and Hindi text', async ({ page }) => {
  await page.goto('/#/csv-to-pdf')
  const main = page.getByRole('main')
  await page.setInputFiles('input[type="file"]', {
    name: 'prices.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('वस्तु,Price\nचाय,₹20\n'),
  })
  await main.getByRole('button', { name: 'Convert to PDF', exact: true }).click()

  const saved = page.waitForEvent('download')
  await main.getByRole('button', { name: /download/i }).click()
  const data = new Uint8Array(await readFile(await (await saved).path()))
  const pdf = await getDocument({ data, verbosity: 0 }).promise
  const { items } = await (await pdf.getPage(1)).getTextContent()
  expect(items.map((item) => item.str.trim()).filter(Boolean)).toEqual(['वस्तु', 'Price', 'चाय', '₹', '20'])
})
