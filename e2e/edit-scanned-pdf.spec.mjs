import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

test.describe('Edit Scanned PDF', () => {
  test('recognizes text on a scanned PDF, edits in place, and exports offline', async ({ page }) => {
    test.setTimeout(120000)

    const externalRequests = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (url.protocol !== 'blob:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        externalRequests.push(req.url())
      }
    })

    // Build a 1-page scanned PDF by embedding the local OCR test PNG image
    const pngBytes = fs.readFileSync('e2e/fixtures/ocr-test.png')
    const doc = await PDFDocument.create()
    const img = await doc.embedPng(pngBytes)
    const pdfPage = doc.addPage([img.width, img.height])
    pdfPage.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height })
    const pdfBuffer = Buffer.from(await doc.save())

    await page.goto('/#/edit-scanned-pdf')

    await page.setInputFiles('input[type="file"]', {
      name: 'scanned.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuffer,
    })

    // Wait for local Tesseract OCR to detect the text region
    const textInput = page.locator('input[aria-label*="DoxDock"]').first()
    await expect(textInput).toBeVisible({ timeout: 90000 })

    // Edit the detected text in place
    await textInput.fill('DoxDock Edited')

    // Apply edits and export
    await page.getByRole('button', { name: /Apply edits/i }).click()
    await expect(page.getByText('Your edited PDF is ready')).toBeVisible({ timeout: 30000 })

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download scanned-edited\.pdf/i }).click(),
    ])
    expect(download.suggestedFilename()).toBe('scanned-edited.pdf')
    expect(externalRequests).toEqual([])
  })
})
