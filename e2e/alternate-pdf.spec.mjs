import { test, expect } from '@playwright/test'
import { mkdtemp, writeFile, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

async function writePdf(path, pageCount, text) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([200, 200])
    page.drawText(`${text} ${i}`, { x: 10, y: 100, size: 8, font })
  }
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
    await writePdf(fronts, 2, 'front')
    await writePdf(backs, 2, 'back')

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

    // Same filename and byte size, different content.
    await writePdf(first, 1, 'A'.repeat(100))
    await writePdf(second, 1, 'B'.repeat(100))
    // Third is byte-identical to the first → genuine duplicate.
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

    // Exactly two accepted (different content) and exactly one skipped (identical).
    const accepted = Number((await main.getByText(/files selected/i).textContent()).match(/\d+/)?.[0] ?? '0')
    const skipped = Number((await main.getByText(/skipped \d+ file/i).textContent()).match(/\d+/)?.[0] ?? '0')
    expect(accepted).toBe(2)
    expect(skipped).toBe(1)
    expect(accepted + skipped).toBe(3)

    expect(externalRequests).toEqual([])
  })
})
