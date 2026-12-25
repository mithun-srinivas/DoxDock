import { test, expect } from '@playwright/test'
import { offline, open, download } from './offline-helpers.mjs'
const image = 'e2e/fixtures/gradient-64.png'

test('ascii-art works offline', async ({ page }) => {
  const external = await offline(page)
  const main = await open(page, 'ascii-art', image)
  await main.getByRole('button', { name: 'Create ASCII art' }).click()
  expect((await download(page, /Download .txt/)).toString().split('\n')[0]).toHaveLength(80)

  expect(external).toEqual([])
})
