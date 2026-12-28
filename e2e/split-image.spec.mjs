import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { unzipSync } from 'fflate'

test.describe('Split Image', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/split-image')
    await page.setInputFiles('input[type="file"]', 'e2e/fixtures/ocr-test.png')
  })

  for (const { label, message } of [
    { label: 'Rows', message: 'Rows must be a whole number between 1 and 20.' },
    { label: 'Columns', message: 'Columns must be a whole number between 1 and 20.' },
  ]) {
    test(`asks for a whole number when ${label} is not one from 1 to 20`, async ({ page }) => {
      const main = page.getByRole('main')
      const field = main.getByLabel(label, { exact: true })
      const splitButton = main.getByRole('button', { name: 'Split image' })

      for (const value of ['2.5', '0', '21', '']) {
        await field.fill(value)
        await expect(main.getByRole('alert')).toHaveText(message)
        await expect(main.getByText(/This will create/)).toHaveCount(0)
        await expect(splitButton).toBeDisabled()
      }

      await field.fill('3')
      await expect(main.getByRole('alert')).toHaveCount(0)
      await expect(main.getByText('This will create 6 tiles')).toBeVisible()
      await expect(splitButton).toBeEnabled()
    })
  }

  test('exports as many tiles as the preview promises', async ({ page }) => {
    const main = page.getByRole('main')
    await main.getByLabel('Rows', { exact: true }).fill('3')
    await main.getByLabel('Columns', { exact: true }).fill('2')
    await expect(main.getByText('This will create 6 tiles')).toBeVisible()

    await main.getByRole('button', { name: 'Split image' }).click()
    await expect(main.getByText('6 files ready')).toBeVisible()

    const downloadPromise = page.waitForEvent('download')
    await main.getByRole('button', { name: 'Download all (.zip)' }).click()
    const zip = unzipSync(await readFile(await (await downloadPromise).path()))
    expect(Object.keys(zip).sort()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `tile-${n}.png`))
  })
})
