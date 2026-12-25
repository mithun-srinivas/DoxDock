import { test, expect } from '@playwright/test'
import { offline, open } from './offline-helpers.mjs'
const image = 'e2e/fixtures/gradient-64.png'

test('meme-generator works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'meme-generator', image)
  await main.getByLabel('Top caption').fill('Test')
  const result = main.getByRole('img', { name: /\.png$/ })
  await expect(result).toBeVisible()
  await expect(result).toHaveJSProperty('naturalWidth', 64)
  await expect(result).toHaveJSProperty('naturalHeight', 64)

  expect(external).toEqual([])
})
