import { test, expect } from '@playwright/test'
import { offline, open } from './offline-helpers.mjs'
const image = 'e2e/fixtures/gradient-64.png'

test('color-eyedropper works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'color-eyedropper', image)
  await main.getByLabel(/Pick a pixel/).press('ArrowRight')
  await expect(main.getByText(/X 33 · Y 32/)).toBeVisible()
  await main.getByRole('button', { name: 'Save swatch' }).click()
  await expect(main.getByText(/Saved swatches/)).toBeVisible()

  expect(external).toEqual([])
})
