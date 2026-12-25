import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { offline, open, download } from './offline-helpers.mjs'
const image = 'e2e/fixtures/gradient-64.png'

test('image-to-base64 works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'image-to-base64', image)
  await main.getByRole('button', { name: 'Decode image' }).click()
  expect(await download(page, /Download image.png/)).toEqual(await readFile(image))

  expect(external).toEqual([])
})
