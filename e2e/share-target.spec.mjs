import { test, expect } from '@playwright/test'

for (const [name, mimeType, tool] of [
  ['sample.pdf', 'application/pdf', 'Compress PDF'],
  ['photo.png', 'image/png', 'Convert Image Format'],
  ['unsupported.txt', 'text/plain', null],
]) {
  test('offline share of ' + name, async ({ page, context, baseURL }) => {
    await page.goto('/')
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await context.setOffline(true)
    // Emulate the OS navigation from outside the app's form-action CSP.
    const sender = await context.newPage()
    await sender.setContent(
      `<form action="${baseURL}/share" method="post" enctype="multipart/form-data"><input type="file" name="file"><button>Share</button></form>`,
    )
    await sender.locator('input').setInputFiles({ name, mimeType, buffer: Buffer.from('test') })
    await sender.locator('button').click()
    const main = sender.locator('main')
    if (!tool) {
      await expect(main.getByRole('alert')).toBeVisible()
      return
    }
    await expect(main.getByText(name)).toBeVisible()
    await main.getByRole('button', { name: tool, exact: true }).click()
    await expect(main.getByRole('heading', { name: tool })).toBeVisible()
    await expect(main.getByText(name)).toBeVisible()
    await sender.reload()
    await expect(main.getByText(name)).toHaveCount(0)
  })
}
