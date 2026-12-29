/* global Image, document */
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import jsQR from 'jsqr'

test('invalidates downloads when QR inputs change and generates the current code', async ({
  page,
}, testInfo) => {
  await page.goto('/#/qr-code')
  const main = page.getByRole('main')
  const content = main.getByPlaceholder(/Text, URL, WIFI/)
  const generate = main.getByRole('button', { name: 'Generate QR code' })
  const png = main.locator('button[title="Download qr-code.png"]')
  const svg = main.locator('button[title="Download qr-code.svg"]')

  await content.fill('FIRST-123')
  await generate.click()
  await expect(png).toBeVisible()
  await expect(svg).toBeVisible()
  await content.fill('SECOND-456')
  await expect(png).toHaveCount(0)
  await expect(svg).toHaveCount(0)

  await generate.click()
  await expect(png).toBeVisible()
  const downloadPromise = page.waitForEvent('download')
  await png.click()
  const download = await downloadPromise
  const path = testInfo.outputPath('qr-code.png')
  await download.saveAs(path)
  const dataUrl = `data:image/png;base64,${(await readFile(path)).toString('base64')}`
  const pixels = await page.evaluate(async (url) => {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    return {
      width: image.width,
      height: image.height,
      data: Array.from(context.getImageData(0, 0, image.width, image.height).data),
    }
  }, dataUrl)
  expect(jsQR(Uint8ClampedArray.from(pixels.data), pixels.width, pixels.height)?.data).toBe('SECOND-456')

  for (const change of [
    () => main.getByRole('spinbutton').fill('320'),
    () => main.getByRole('combobox').selectOption('H'),
    () => main.locator('input[type="color"]').nth(0).fill('#112233'),
    () => main.locator('input[type="color"]').nth(1).fill('#eeeeee'),
  ]) {
    await change()
    await expect(png).toHaveCount(0)
    await expect(svg).toHaveCount(0)
    await generate.click()
    await expect(png).toBeVisible()
    await expect(svg).toBeVisible()
  }
})

test('keeps the preview when clearing size resolves to the existing default', async ({ page }) => {
  await page.goto('/#/qr-code')
  const main = page.getByRole('main')
  const size = main.getByRole('spinbutton', { name: 'Size' })
  const preview = main.getByRole('img', { name: 'QR code preview' })
  const png = main.locator('button[title="Download qr-code.png"]')

  await expect(size).toHaveValue('256')
  await expect(preview).toBeVisible()
  await main.getByRole('button', { name: 'Generate QR code' }).click()
  await expect(png).toBeVisible()
  await size.fill('')
  await expect(size).toHaveValue('256')
  await expect(preview).toBeVisible()
  await expect(png).toBeVisible()
})
