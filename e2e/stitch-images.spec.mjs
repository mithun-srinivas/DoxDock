import { test, expect } from '@playwright/test'
import { offline, open } from './offline-helpers.mjs'
const image = 'e2e/fixtures/gradient-64.png'

test('stitch-images works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'stitch-images', [image, image])
  await main
    .getByRole('button', { name: /Move .* down/ })
    .first()
    .click()
  const result = main.getByRole('img', { name: /\.png$/ })
  await expect(result).toBeVisible()
  await expect(result).toHaveJSProperty('naturalWidth', 64)
  await expect(result).toHaveJSProperty('naturalHeight', 136)

  expect(external).toEqual([])
})
