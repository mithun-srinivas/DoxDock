import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { offline, open, download } from './offline-helpers.mjs'

test('text-to-pdf works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'text-to-pdf')
  await main.getByRole('textbox').fill('Hello world\nनमस्ते')
  await main.getByRole('button', { name: 'Create PDF' }).click()
  expect((await PDFDocument.load(await download(page, /Download PDF/))).getPageCount()).toBe(1)

  expect(external).toEqual([])
})
