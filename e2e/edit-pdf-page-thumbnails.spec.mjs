import { expect, test } from '@playwright/test'
import { PDFDocument, rgb } from 'pdf-lib'

test('renders thumbnails on demand and navigates by click and keyboard', async ({ page, context }) => {
  const pdf = await PDFDocument.create()
  const colors = [rgb(1, 0, 0), rgb(0, 1, 0), rgb(0, 0, 1)]
  for (let index = 0; index < 16; index++) {
    pdf.addPage([400, 500]).drawRectangle({
      x: 0,
      y: 0,
      width: 400,
      height: 500,
      color: colors[index % colors.length],
    })
  }

  await page.goto('/edit-pdf?standalone=1')
  const filePicker = page.locator('input[type="file"][accept*="pdf"]')
  await expect(filePicker).toBeAttached()
  // Load the route before going offline, as a user would with the installed app.
  await context.setOffline(true)
  await filePicker.setInputFiles({
    name: 'pages.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  })

  const rail = page.getByRole('navigation', { name: 'Page thumbnails' })
  const pageButton = (number) => rail.getByRole('button', { name: `Go to page ${number}`, exact: true })
  await pageButton(1).scrollIntoViewIfNeeded()
  await expect(pageButton(1).locator('img')).toBeVisible()
  await expect(pageButton(16).locator('img')).toHaveCount(0)

  await pageButton(2).click()
  await expect(page.getByText('Page 2 / 16', { exact: true })).toBeVisible()
  await expect(pageButton(2)).toHaveAttribute('aria-current', 'page')

  await pageButton(2).press('ArrowDown')
  await expect(pageButton(3)).toBeFocused()
  await expect(pageButton(2)).toHaveAttribute('aria-current', 'page')
  await pageButton(3).press('Enter')
  await expect(pageButton(3)).toHaveAttribute('aria-current', 'page')
  await expect.poll(() => page.locator('canvas').evaluate((canvas) =>
    Array.from(canvas.getContext('2d').getImageData(30, 30, 1, 1).data)
  )).toEqual([0, 0, 255, 255])

  await pageButton(16).scrollIntoViewIfNeeded()
  await expect(pageButton(16).locator('img')).toBeVisible()
  await pageButton(16).click()
  await expect(page.getByText('Page 16 / 16', { exact: true })).toBeVisible()
})
