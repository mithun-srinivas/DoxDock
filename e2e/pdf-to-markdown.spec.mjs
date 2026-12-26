import { test, expect } from '@playwright/test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { readFile } from 'node:fs/promises'

async function samplePdf(imageOnly = false) {
  const pdf = await PDFDocument.create()
  if (!imageOnly) {
    const page = pdf.addPage()
    const write = (text, y, size = 12, x = 40, font) => page.drawText(text, { x, y, size, font })
    write('Field notes', 750, 24)
    write('Weekly review', 705, 17)
    write('• Read the report', 675)
    write('• Share the results', 655)
    write('Region', 610)
    write('North', 590)
    write('South', 570)
    write('Orders', 610, 12, 200)
    write('42', 590, 12, 200)
    write('35', 570, 12, 200)
    write('total = 42 + 35', 525, 12, 40, await pdf.embedFont(StandardFonts.Courier))
  }
  const image = await pdf.embedPng(await readFile('e2e/fixtures/ocr-test.png'))
  pdf.addPage().drawImage(image, { x: 40, y: 400, width: 300, height: 120 })
  return { name: 'field.notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) }
}

test('converts offline, preserves the preview in the download and flags scans', async ({ page, context }) => {
  await page.goto('/')
  const origin = new URL(page.url()).origin
  const external = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http') && url.origin !== origin) external.push(request.url())
  })
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.goto('/pdf-to-markdown')
  const input = page.locator('main input[type=file]')
  const convert = page.getByRole('button', { name: 'Convert to Markdown' })
  await input.setInputFiles(await samplePdf())
  await convert.click()
  const preview = page.getByLabel('Markdown preview')
  await expect(preview).toHaveValue(
    '# Field notes\n\n## Weekly review\n\n- Read the report\n- Share the results\n\n| Region | Orders |\n| --- | --- |\n| North | 42 |\n| South | 35 |\n\n```\ntotal = 42 + 35\n```',
  )
  await expect(page.getByText(/Pages without text: 2/)).toBeVisible()
  // Keep the clipboard local to the page, even on headless runners without OS clipboard access.
  await page.evaluate(() => {
    let text = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(value) {
          text = value
        },
        async readText() {
          return text
        },
      },
    })
  })
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect(page.getByText('Copied!')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await preview.inputValue())
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download .md' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('field.notes.md')
  expect(await readFile(await file.path(), 'utf8')).toBe(await preview.inputValue())
  await page.getByRole('combobox', { name: 'Output' }).selectOption('text')
  await expect(page.getByLabel('Plain text preview')).toHaveValue(/^Field notes/)
  await page.getByRole('combobox', { name: 'Output' }).selectOption('markdown')
  await expect(preview).toBeVisible()
  await input.setInputFiles(await samplePdf(true))
  await convert.click()
  await expect(page.getByText('No extractable text found')).toBeVisible()
  await expect(page.locator('main').getByText(/Image OCR/)).toBeVisible()
  await expect(preview).toHaveCount(0)
  expect(external).toEqual([])
})

test('Extract Text still defaults to plain text and exports the preview as a .txt file', async ({ page }) => {
  await page.goto('/extract-text')
  await page.locator('main input[type=file]').setInputFiles(await samplePdf())
  await expect(page.getByRole('combobox', { name: 'Output' })).toHaveValue('text')
  await page.getByRole('button', { name: 'Extract text', exact: true }).click()
  const preview = page.getByLabel('Plain text preview')
  await expect(preview).toHaveValue(/^Field notes\s+Weekly review[\s\S]*total = 42 \+ 35$/)
  await expect(page.getByText(/Pages without text: 2/)).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download .txt' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('field.notes.txt')
  expect(await readFile(await file.path(), 'utf8')).toBe(await preview.inputValue())
})
