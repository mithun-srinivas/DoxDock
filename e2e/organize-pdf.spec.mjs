import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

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

async function openReview(page, doc) {
  await page.goto('/#/organize-pdf')
  await page.setInputFiles('input[type="file"]', {
    name: 'review.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  })
  const scan = page.getByRole('button', { name: /Auto-detect blank/ })
  await scan.click()
  return scan
}

test('reviews byte-different copies offline and confirms only checked pages', async ({ page }) => {
  const doc = await PDFDocument.create()
  for (const [i, text] of ['Invoice 1', 'Invoice 2', 'Invoice 1'].entries()) {
    const sheet = doc.addPage([400, 600])
    if (i === 2) sheet.drawRectangle({ x: 0, y: 0, width: 20, height: 20, color: rgb(1, 1, 1) })
    sheet.drawText(text, { x: 30, y: 400, size: 12 })
  }
  doc.addPage([400, 600])
  const scan = await openReview(page, doc)
  const review = page.getByRole('region', { name: 'Page cleanup' })
  await expect(review.getByRole('checkbox')).toHaveCount(3)
  await expect(review.getByText(/Duplicate group/)).toBeVisible()
  await expect(review.getByRole('checkbox', { name: /Remove page 3/ })).toBeChecked()
  await page.context().setOffline(true)
  await page.getByRole('button', { name: /Rotate page at position 2/ }).click()
  await expect(review.getByRole('checkbox')).toHaveCount(0)
  await scan.click()
  const blank = review.getByRole('checkbox', { name: /Remove page 4/ })
  await blank.press('Space')
  await expect(blank).not.toBeChecked()
  const cards = page.getByRole('list', { name: 'Pages in output PDF' }).getByRole('listitem')
  await expect(cards).toHaveCount(4)
  await review.getByRole('button', { name: 'Confirm removal (1)' }).click()
  await expect(cards).toHaveCount(3)
  await expect(cards.last().getByAltText(/original page 4/)).toBeVisible()
  await page.getByRole('button', { name: 'Apply changes' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /Download .*organized.pdf/ }).click()
  const output = await PDFDocument.load(await readFile(await (await download).path()))
  expect(output.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0])
})

test('detects manual copies and respects rotation', async ({ page }) => {
  const doc = await PDFDocument.load(await createPdf([[100, 150]]))
  const scan = await openReview(page, doc)
  await expect(page.getByText(/No blank or duplicate/)).toBeVisible()
  await page.getByRole('button', { name: /Duplicate page at position 1/ }).click()
  await scan.click()
  await expect(page.getByRole('checkbox', { name: /Remove page 2/ })).toBeChecked()
  await page.getByRole('button', { name: /Rotate page at position 2/ }).click()
  await scan.click()
  await expect(page.getByText(/No blank or duplicate/)).toBeVisible()
})

test('prevents confirming every blank page', async ({ page }) => {
  const doc = await PDFDocument.create()
  doc.addPage()
  doc.addPage()
  await openReview(page, doc)
  const first = page.getByRole('checkbox', { name: /Remove page 1/ })
  await expect(first).not.toBeChecked()
  await first.check()
  await expect(page.getByRole('button', { name: /Confirm removal/ })).toBeDisabled()
})

test('rejects empty and malformed input without leaving a review', async ({ page }) => {
  const doc = await PDFDocument.create()
  doc.addPage()
  await openReview(page, doc)
  for (const buffer of [Buffer.from('bad pdf'), Buffer.alloc(0)]) {
    await page.setInputFiles('input[type="file"]', {
      name: 'invalid.pdf',
      mimeType: 'application/pdf',
      buffer,
    })
    await expect(page.getByText('Couldn’t open this PDF')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Page cleanup' })).toHaveCount(0)
  }
})

test('distinguishes near-white paper from faint text', async ({ page }) => {
  const doc = await PDFDocument.create()
  doc.addPage([400, 600]).drawRectangle({ width: 400, height: 600, color: rgb(0.98, 0.98, 0.98) })
  doc.addPage([400, 600]).drawText('Faint note', { x: 40, y: 400, size: 12, color: rgb(0.93, 0.93, 0.93) })
  const scan = await openReview(page, doc)
  await expect(page.getByRole('checkbox', { name: /Remove page 1/ })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: /Remove page 2/ })).toHaveCount(0)
  await page.getByLabel('Blank page sensitivity').selectOption('low')
  await scan.click()
  await expect(page.getByText(/No blank or duplicate/)).toBeVisible()
})

test('cancelling review preserves all pages and a new scan restores defaults', async ({ page }) => {
  const doc = await PDFDocument.create()
  doc.addPage()
  doc.addPage()
  const scan = await openReview(page, doc)
  const second = page.getByRole('checkbox', { name: /Remove page 2/ })
  await second.uncheck()
  await page.getByRole('button', { name: 'Cancel review' }).press('Enter')
  await expect(second).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Confirm removal/ })).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Pages in output PDF' }).getByRole('listitem')).toHaveCount(2)
  await scan.click()
  await expect(second).toBeChecked()
})
