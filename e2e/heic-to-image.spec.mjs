import fs from 'node:fs'
import { test, expect } from '@playwright/test'

test.describe('HEIC to JPG / PNG converter', () => {
  const trackExternal = (page) => {
    const external = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (url.protocol !== 'blob:' && url.protocol !== 'data:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        external.push(req.url())
      }
    })
    return external
  }

  test('converts a single HEIC file to JPEG and PNG offline with zero external requests', async ({ page }) => {
    const external = trackExternal(page)

    await page.goto('/#/heic-to-image')
    await page.waitForSelector('text=Drop HEIC/HEIF photos here or click to browse', { timeout: 10000 })

    await page.setInputFiles('input[type="file"]', 'e2e/fixtures/gradient-64.heic')
    await page.getByRole('main').getByRole('button', { name: 'Convert' }).click()

    await page.waitForSelector('text=gradient-64.jpg', { timeout: 30000 })
    await expect(page.getByRole('main').getByRole('button', { name: 'Download' })).toBeVisible()

    // Switch to PNG and convert again.
    await page.getByRole('main').getByLabel('Convert to').selectOption('png')
    await page.getByRole('main').getByRole('button', { name: 'Convert' }).click()
    await page.waitForSelector('text=gradient-64.png', { timeout: 30000 })

    expect(external).toEqual([])
  })

  test('supports batch conversion with ZIP download and zero external requests', async ({ page }) => {
    const external = trackExternal(page)
    const buf = fs.readFileSync('e2e/fixtures/gradient-64.heic')

    await page.goto('/#/heic-to-image')
    await page.waitForSelector('text=Drop HEIC/HEIF photos here or click to browse', { timeout: 10000 })

    await page.setInputFiles('input[type="file"]', [
      { name: 'photo-1.heic', mimeType: 'image/heic', buffer: buf },
      { name: 'photo-2.heic', mimeType: 'image/heic', buffer: buf },
    ])

    await page.getByRole('main').getByRole('button', { name: 'Convert 2 files' }).click()
    await page.waitForSelector('text=2 files ready', { timeout: 30000 })
    await expect(page.getByRole('main').getByRole('button', { name: 'Download all (.zip)' })).toBeVisible()
    await expect(page.getByRole('main').getByText('photo-1.jpg')).toBeVisible()
    await expect(page.getByRole('main').getByText('photo-2.jpg')).toBeVisible()

    expect(external).toEqual([])
  })
})
