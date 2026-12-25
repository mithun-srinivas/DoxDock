import { test, expect } from '@playwright/test'
import { offline, open } from './offline-helpers.mjs'

test('placeholder-image works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'placeholder-image')
  const result = main.getByRole('img', { name: /\.png$/ })
  await expect(result).toBeVisible()
  await expect(result).toHaveJSProperty('naturalWidth', 800)
  await expect(result).toHaveJSProperty('naturalHeight', 600)

  expect(external).toEqual([])
})
