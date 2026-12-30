import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

// Build a real PNG of an exact size in the browser, so no fixture files are needed.
async function makePng(page, name, width, height) {
  const base64 = await page.locator('body').evaluate(
    (body, size) => {
      const canvas = body.ownerDocument.createElement('canvas')
      canvas.width = size.width
      canvas.height = size.height
      canvas.getContext('2d').fillRect(0, 0, size.width, size.height)
      return canvas.toDataURL('image/png').split(',')[1]
    },
    { width, height },
  )
  return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') }
}

// A PNG stores its width and height as big-endian integers at bytes 16 and 20.
async function downloadedSize(page) {
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('main').getByRole('button', { name: 'Download' }).click()
  const download = await downloadPromise
  const png = await readFile(await download.path())
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

test.describe('Resize Image with Keep aspect ratio on', () => {
  const landscape = { name: 'landscape.png', width: 160, height: 80 }
  const portrait = { name: 'portrait.png', width: 80, height: 160 }

  for (const { from, to, before, after } of [
    { from: landscape, to: portrait, before: '60', after: '240' },
    { from: portrait, to: landscape, before: '240', after: '60' },
  ]) {
    test(`updates the height when ${from.name} is replaced by ${to.name}`, async ({ page }) => {
      const main = page.getByRole('main')
      await page.goto('/#/resize-image')
      const fileInput = page.locator('input[type="file"]')

      await fileInput.setInputFiles(await makePng(page, from.name, from.width, from.height))
      await main.getByLabel('Width (px)').fill('120')
      await expect(main.getByLabel('Height (px)')).toHaveValue(before)

      await fileInput.setInputFiles(await makePng(page, to.name, to.width, to.height))
      await expect(main.getByText(`${to.width}×${to.height}`)).toBeVisible()
      await expect(main.getByLabel('Width (px)')).toHaveValue('120')
      await expect(main.getByLabel('Height (px)')).toHaveValue(after)

      await main.getByRole('button', { name: 'Resize', exact: true }).click()
      expect(await downloadedSize(page)).toEqual({ width: 120, height: Number(after) })
    })
  }

  test('updates the height when the image is replaced in Percentage mode', async ({ page }) => {
    const main = page.getByRole('main')
    await page.goto('/#/resize-image')
    const fileInput = page.locator('input[type="file"]')

    await fileInput.setInputFiles(await makePng(page, landscape.name, landscape.width, landscape.height))
    await main.getByLabel('Width (px)').fill('120')
    await expect(main.getByLabel('Height (px)')).toHaveValue('60')

    await main.getByLabel('Resize by').selectOption('percent')
    await fileInput.setInputFiles(await makePng(page, portrait.name, portrait.width, portrait.height))
    await expect(main.getByText(`${portrait.width}×${portrait.height}`)).toBeVisible()

    await main.getByLabel('Resize by').selectOption('dimensions')
    await expect(main.getByLabel('Height (px)')).toHaveValue('240')
  })
})
