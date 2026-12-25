import { test, expect } from '@playwright/test'
import { offline, open } from './offline-helpers.mjs'
const image = 'e2e/fixtures/gradient-64.png'

test('round-crop works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'round-crop', image)
  const result = main.getByRole('img', { name: /\.png$/ })
  await expect(result).toBeVisible()
  await expect(result).toHaveJSProperty('naturalWidth', 64)
  await expect(result).toHaveJSProperty('naturalHeight', 64)
  const alpha = await result.evaluate((img) => {
    const ctx = img.ownerDocument.createElement('canvas').getContext('2d')
    ctx.drawImage(img, 0, 0)
    return ctx.getImageData(0, 0, 1, 1).data[3]
  })
  expect(alpha).toBe(0)

  expect(external).toEqual([])
})
