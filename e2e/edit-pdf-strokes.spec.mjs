import { expect, test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

test('moves ink and lines, adjusts both line endpoints, and undoes a move', async ({ page, context }) => {
  const pdf = await PDFDocument.create()
  pdf.addPage([400, 500])
  await page.goto('/edit-pdf?standalone=1')
  const picker = page.locator('input[accept*="pdf"]')
  await expect(picker).toBeAttached()
  await context.setOffline(true)
  await picker.setInputFiles({
    name: 'strokes.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  })

  const surface = page.locator('canvas')
  await surface.scrollIntoViewIfNeeded()
  const drag = async (fromX, fromY, toX, toY) => {
    const { x, y } = await surface.boundingBox()
    await page.mouse.move(x + fromX, y + fromY)
    await page.mouse.down()
    await page.mouse.move(x + toX, y + toY, { steps: 5 })
    await page.mouse.up()
  }
  const tool = (name) => page.getByRole('button', { name, exact: true })

  await tool('Draw').click()
  await surface.scrollIntoViewIfNeeded()
  await drag(45, 65, 140, 65)
  await tool('Line').click()
  await surface.scrollIntoViewIfNeeded()
  await drag(50, 130, 150, 130)
  await tool('Select / move').click()
  await surface.scrollIntoViewIfNeeded()

  const ink = page
    .getByRole('group', { name: 'Move ink stroke with arrow keys' })
    .locator('polyline:not([aria-hidden])')
  const oldPoints = await ink.getAttribute('points')
  await drag(90, 65, 110, 90)
  await expect(ink).not.toHaveAttribute('points', oldPoints)
  await tool('Undo').click()
  await expect(ink).toHaveAttribute('points', oldPoints)

  await surface.scrollIntoViewIfNeeded()
  const line = page
    .getByRole('group', { name: 'Move line with arrow keys' })
    .locator('line:not([aria-hidden])')
  const coordinate = async (name) => Number(await line.getAttribute(name))
  await drag(100, 130, 120, 145)
  await expect.poll(() => coordinate('x1')).toBeCloseTo(70, 1)
  await expect.poll(() => coordinate('x2')).toBeCloseTo(170, 1)
  await expect.poll(() => coordinate('y1')).toBeCloseTo(145, 1)
  await drag(70, 145, 60, 160)
  await expect.poll(() => coordinate('x1')).toBeCloseTo(60, 1)
  await expect.poll(() => coordinate('x2')).toBeCloseTo(170, 1)
  await expect.poll(() => coordinate('y1')).toBeCloseTo(160, 1)

  const end = page.getByRole('group', { name: 'Adjust line end with arrow keys' })
  await end.press('Shift+ArrowRight')
  await expect.poll(() => coordinate('x2')).toBeGreaterThan(170)
  await expect.poll(() => coordinate('x1')).toBeCloseTo(60, 1)

  await surface.scrollIntoViewIfNeeded()
  await drag(60, 160, -10, 160)
  await expect.poll(() => coordinate('x1')).toBeCloseTo(0, 1)
  await tool('Undo').click()
  await expect.poll(() => coordinate('x1')).toBeCloseTo(60, 1)
  await expect.poll(() => coordinate('x2')).toBeGreaterThan(170)
})
