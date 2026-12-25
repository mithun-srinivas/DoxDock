import { test, expect } from '@playwright/test'

test('switches languages offline and retains the selected file', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await context.setOffline(true)
  const selector = page.getByLabel('Language / भाषा')
  await selector.selectOption('hi')
  const main = page.locator('main')
  await expect(main.getByRole('heading', { level: 1 })).toContainText('निजी टूलकिट')
  await main.getByRole('button', { name: /^तस्वीर के रंग उलटें/ }).click()
  await main
    .locator('input[type=file]')
    .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from('test') })
  await expect(main.getByRole('button', { name: 'रंग उलटें' })).toBeVisible()
  await selector.selectOption('en')
  await expect(main.getByRole('button', { name: 'Invert colors' })).toBeVisible()
  await expect(main.getByText('sample.png')).toBeVisible()
  await page.reload()
  await expect(selector).toHaveValue('en')
})
