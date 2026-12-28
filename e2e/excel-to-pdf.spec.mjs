import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'

test.describe('Excel to PDF', () => {
  for (const name of ['spreadsheet-sample.xlsx', 'spreadsheet-sample.ods']) {
    test(`converts ${name} fully offline`, async ({ page }) => {
      test.setTimeout(120000)

      const externalRequests = []
      page.on('request', (req) => {
        const url = new URL(req.url())
        if (url.protocol !== 'blob:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
          externalRequests.push(req.url())
        }
      })

      await page.goto('/#/excel-to-pdf')
      const main = page.getByRole('main')
      await page.setInputFiles('input[type="file"]', `e2e/fixtures/${name}`)

      // Hidden sheets are listed but not selected.
      await expect(main.getByRole('checkbox', { name: 'Sales' })).toBeChecked({ timeout: 30000 })
      await expect(main.getByRole('checkbox', { name: /Hidden notes/ })).not.toBeChecked()
      await main.getByRole('checkbox', { name: 'Wide' }).uncheck()

      await main.getByRole('button', { name: 'Convert to PDF', exact: true }).click()
      const download = main.getByRole('button', { name: /download/i })
      await expect(download).toBeVisible({ timeout: 90000 })
      await expect(main.getByText('Skipped “Blank”')).toBeVisible()

      const saved = page.waitForEvent('download')
      await download.click()
      const pdf = await PDFDocument.load(await readFile(await (await saved).path()))
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(3) // Sales takes two pages, Totals one

      expect(externalRequests).toEqual([])
    })
  }

  test('explains that a password-protected workbook cannot be read', async ({ page }) => {
    await page.goto('/#/excel-to-pdf')
    await page.setInputFiles('input[type="file"]', 'e2e/fixtures/spreadsheet-locked.xlsx')
    await expect(page.getByRole('alert')).toContainText('protected with a password', { timeout: 30000 })
  })
})
