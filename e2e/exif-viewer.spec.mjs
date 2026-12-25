import { test, expect } from '@playwright/test'
import { offline, open } from './offline-helpers.mjs'
const image = 'e2e/fixtures/gradient-64.png'

test('exif-viewer works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'exif-viewer', image)
  await expect(main.getByText(/No EXIF metadata/)).toBeVisible()

  expect(external).toEqual([])
})
