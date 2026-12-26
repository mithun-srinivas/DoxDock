import { test, expect } from '@playwright/test'

test.describe('Pencil Sketch', () => {
  test('processes an image locally, previews, and downloads PNG with zero external requests', async ({ page }) => {
    const externalRequests = []

    page.on('request', (req) => {
      const url = new URL(req.url())
      if (url.protocol !== 'blob:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        externalRequests.push(req.url())
      }
    })

    await page.goto('/#/pencil-sketch')
    await page.waitForSelector('text=Drop an image here or click to browse', { timeout: 10000 })

    await page.setInputFiles('input[type="file"]', 'e2e/fixtures/ocr-test.png')
    await expect(page.getByText('ocr-test.png')).toBeVisible()

    const generateBtn = page.getByRole('main').getByRole('button', { name: 'Generate Pencil Sketch' })
    await generateBtn.click()

    const previewImg = page.getByRole('main').locator('img[alt="ocr-test-sketch.png"]')
    await expect(previewImg).toBeVisible({ timeout: 15000 })
    const naturalWidth = await previewImg.evaluate((img) => img.naturalWidth)
    expect(naturalWidth).toBeGreaterThan(0)

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('main').getByRole('button', { name: 'Download' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe('ocr-test-sketch.png')

    expect(externalRequests).toEqual([])
  })

  test('shows a useful error for non-image files', async ({ page }) => {
    await page.goto('/#/pencil-sketch')
    await page.waitForSelector('text=Drop an image here or click to browse', { timeout: 10000 })

    await page.setInputFiles('input[type="file"]', 'e2e/fixtures/protect-pdf-test.pdf')
    await page.getByRole('main').getByRole('button', { name: 'Generate Pencil Sketch' }).click()

    await expect(page.getByText('Sketch generation failed')).toBeVisible({ timeout: 10000 })
    await expect(page.getByText(/Unsupported file type/i)).toBeVisible()
  })
})
