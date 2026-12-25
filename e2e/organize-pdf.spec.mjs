import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts } from 'pdf-lib'

async function createPdf(
  sizes = [
    [100, 150],
    [120, 160],
    [140, 170],
  ],
) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)

  sizes.forEach((size, index) => {
    doc.addPage(size).drawText(`Page ${index + 1}`, { x: 12, y: 12, size: 10, font })
  })

  return Buffer.from(await doc.save())
}

test.describe('Organize PDF', () => {
  test('rotates, duplicates, reorders, and deletes pages in the downloaded PDF', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120000)

    const externalRequests = []
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (url.protocol !== 'blob:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        externalRequests.push(request.url())
      }
    })

    const main = page.getByRole('main')
    await page.goto('/#/organize-pdf')
    await page.setInputFiles('input[type="file"]', {
      name: 'pages.pdf',
      mimeType: 'application/pdf',
      buffer: await createPdf(),
    })

    const rotateOriginal = main.getByRole('button', {
      name: 'Rotate page at position 2, original page 2 90 degrees clockwise',
    })
    await expect(rotateOriginal).toBeVisible({ timeout: 90000 })
    await rotateOriginal.click()
    await rotateOriginal.click()
    await main.getByRole('button', { name: 'Duplicate page at position 2, original page 2' }).click()
    await main
      .getByRole('button', { name: 'Rotate page at position 3, original page 2 90 degrees clockwise' })
      .click()
    await main.getByRole('button', { name: 'Duplicate page at position 2, original page 2' }).click()

    const pageCards = main.getByRole('list', { name: 'Pages in output PDF' }).getByRole('listitem')
    await expect(pageCards).toHaveCount(5)
    await pageCards.nth(4).dragTo(pageCards.nth(0))
    await expect(pageCards.nth(0).getByAltText('Page 1, from original page 3')).toBeVisible()
    await main.getByRole('button', { name: 'Delete page at position 4, original page 2' }).click()
    await expect(pageCards).toHaveCount(4)
    await main.getByRole('button', { name: 'Apply changes' }).click()

    const downloadButton = main.getByRole('button', { name: /Download .*organized\.pdf/i })
    await expect(downloadButton).toBeVisible({ timeout: 90000 })
    const downloadPromise = page.waitForEvent('download')
    await downloadButton.click()
    const download = await downloadPromise
    await download.saveAs(testInfo.outputPath('organized.pdf'))

    const output = await PDFDocument.load(await readFile(testInfo.outputPath('organized.pdf')))
    expect(output.getPages().map((pdfPage) => [pdfPage.getSize().width, pdfPage.getSize().height])).toEqual([
      [140, 170],
      [100, 150],
      [120, 160],
      [120, 160],
    ])
    expect(output.getPages().map((pdfPage) => pdfPage.getRotation().angle)).toEqual([0, 0, 180, 270])
    expect(output.getPages().every((pdfPage) => pdfPage.node.Contents() != null)).toBe(true)
    expect(externalRequests).toEqual([])
  })

  test('restores the source pages after every page is deleted', async ({ page }) => {
    const main = page.getByRole('main')
    await page.goto('/#/organize-pdf')
    await page.setInputFiles('input[type="file"]', {
      name: 'one-page.pdf',
      mimeType: 'application/pdf',
      buffer: await createPdf([[100, 150]]),
    })

    await main.getByRole('button', { name: 'Delete page at position 1, original page 1' }).click()
    await expect(main.getByRole('status')).toContainText('All pages were removed')
    await main.getByRole('button', { name: 'Restore pages' }).click()
    await expect(
      main.getByRole('button', { name: 'Rotate page at position 1, original page 1 90 degrees clockwise' }),
    ).toBeVisible()
  })
})
