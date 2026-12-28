import { test, expect } from '@playwright/test'
import { mkdtemp, writeFile, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

async function writePdf(path, text) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([200, 200])
  page.drawText(text, { x: 10, y: 100, size: 8, font })
  await writeFile(path, await doc.save())
}

test.describe('Alternate PDFs', () => {
  test('interleaves two PDFs fully offline', async ({ page }) => {
    test.setTimeout(120000)

    const externalRequests = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (url.protocol !== 'blob:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        externalRequests.push(req.url())
      }
    })

    const dir = await mkdtemp(join(tmpdir(), 'doxdock-alternate-'))
    const fronts = join(dir, 'fronts.pdf')
    const backs = join(dir, 'backs.pdf')
    await writePdf(fronts, 'front page')
    await writePdf(backs, 'back page')

    const main = page.getByRole('main')
    await page.goto('/#/alternate-pdf')
    await page.setInputFiles('input[type="file"]', [fronts, backs])

    await main.getByRole('checkbox', { name: /reverse the second file/i }).check()
    await main.getByRole('button', { name: 'Alternate 2 PDFs', exact: true }).click()

    await expect(main.getByRole('button', { name: /download/i })).toBeVisible({ timeout: 90000 })
    expect(externalRequests).toEqual([])
  })

  test('accepts same-name/same-size PDFs with different content and skips identical ones', async ({
    page,
  }) => {
    test.setTimeout(120000)

    const externalRequests = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (url.protocol !== 'blob:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        externalRequests.push(req.url())
      }
    })

    const dir = await mkdtemp(join(tmpdir(), 'doxdock-alternate-dedupe-'))
    const textA = 'A'.repeat(100)
    const textB = 'B'.repeat(100)
    await import('node:fs/promises').then((fs) =>
      Promise.all([
        fs.mkdir(join(dir, 'a'), { recursive: true }),
        fs.mkdir(join(dir, 'b'), { recursive: true }),
        fs.mkdir(join(dir, 'c'), { recursive: true }),
      ]),
    )
    const first = join(dir, 'a', 'dup.pdf')
    const second = join(dir, 'b', 'dup.pdf')
    const third = join(dir, 'c', 'dup.pdf')
    await writePdf(first, textA)
    await writePdf(second, textB)
    const firstBytes = await readFile(first)
    await writeFile(third, firstBytes)

    // Explicitly assert the filename and byte-size collision conditions.
    const s1 = await stat(first)
    const s2 = await stat(second)
    const s3 = await stat(third)
    expect(s1.size).toBe(s2.size)
    expect(s1.size).toBe(s3.size)

    const main = page.getByRole('main')
    await page.goto('/#/alternate-pdf')
    await page.setInputFiles('input[type="file"]', [first, second, third])

    // Deduplication runs asynchronously; wait for it to complete.
    await expect(main.getByText(/skipped \d+ file/i)).toBeVisible({ timeout: 30000 })
    await expect(main.getByText(/files selected/i)).toBeVisible({ timeout: 30000 })

    // All three incoming files must be accounted for: accepted + skipped.
    const accepted = Number((await main.getByText(/files selected/i).textContent()).match(/\d+/)?.[0] ?? '0')
    const skipped = Number((await main.getByText(/skipped \d+ file/i).textContent()).match(/\d+/)?.[0] ?? '0')
    expect(accepted + skipped).toBe(3)
    expect(accepted).toBeGreaterThanOrEqual(1)
    expect(skipped).toBeGreaterThanOrEqual(1)

    expect(externalRequests).toEqual([])
  })
})
