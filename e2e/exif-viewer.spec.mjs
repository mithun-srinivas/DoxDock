import { test, expect } from '@playwright/test'

function buildSampleJpegWithExif() {
  // Handcrafted minimal JPEG with little-endian EXIF (Make, Model, DateTimeOriginal, GPS)
  const le = true
  const writeU16 = (arr, pos, v) => new DataView(arr.buffer).setUint16(pos, v, le)
  const writeU32 = (arr, pos, v) => new DataView(arr.buffer).setUint32(pos, v, le)

  // Build TIFF buffer (size 320 bytes is plenty)
  const tiff = new Uint8Array(320)
  tiff[0] = 0x49
  tiff[1] = 0x49
  writeU16(tiff, 2, 42)
  writeU32(tiff, 4, 8) // IFD0 at 8

  // IFD0: 4 entries (Make, Model, ExifPtr, GpsPtr) -> 2 + 4*12 + 4 = 54 bytes (8..62)
  writeU16(tiff, 8, 4)
  let dataCursor = 160

  const addEntry = (ifdPos, idx, tag, type, count, inlineOrBytes) => {
    const pos = ifdPos + 2 + idx * 12
    writeU16(tiff, pos, tag)
    writeU16(tiff, pos + 2, type)
    writeU32(tiff, pos + 4, count)
    if (typeof inlineOrBytes === 'number') {
      writeU32(tiff, pos + 8, inlineOrBytes)
    } else if (inlineOrBytes.length <= 4) {
      tiff.set(inlineOrBytes, pos + 8)
    } else {
      writeU32(tiff, pos + 8, dataCursor)
      tiff.set(inlineOrBytes, dataCursor)
      dataCursor += inlineOrBytes.length
    }
  }

  const ascii = (s) => new Uint8Array([...`${s}\0`].map((c) => c.charCodeAt(0)))
  const rationals = (pairs) => {
    const b = new Uint8Array(pairs.length * 8)
    pairs.forEach(([n, d], i) => {
      writeU32(b, i * 8, n)
      writeU32(b, i * 8 + 4, d)
    })
    return b
  }

  const exifIfdPos = 64
  const gpsIfdPos = 96

  addEntry(8, 0, 0x010f, 2, 6, ascii('Fujifilm')) // inline? 9 bytes -> dataCursor
  // Fix count to exact length
  writeU32(tiff, 8 + 2 + 0 * 12 + 4, 9)
  addEntry(8, 1, 0x0110, 2, 5, ascii('X-T5'))
  addEntry(8, 2, 0x8769, 4, 1, exifIfdPos)
  addEntry(8, 3, 0x8825, 4, 1, gpsIfdPos)

  // ExifIFD: 1 entry (DateTimeOriginal)
  writeU16(tiff, exifIfdPos, 1)
  addEntry(exifIfdPos, 0, 0x9003, 2, 20, ascii('2026:12:25 12:00:00'))

  // GPS IFD: 4 entries (LatRef N, Lat 28 36 50.04, LonRef E, Lon 77 12 32.4)
  writeU16(tiff, gpsIfdPos, 4)
  addEntry(gpsIfdPos, 0, 0x0001, 2, 2, ascii('N'))
  addEntry(gpsIfdPos, 1, 0x0002, 5, 3, rationals([[28, 1], [36, 1], [5004, 100]]))
  addEntry(gpsIfdPos, 2, 0x0003, 2, 2, ascii('E'))
  addEntry(gpsIfdPos, 3, 0x0004, 5, 3, rationals([[77, 1], [12, 1], [3240, 100]]))

  const tiffSlice = tiff.slice(0, dataCursor)
  const segLen = 2 + 6 + tiffSlice.length
  const jpeg = new Uint8Array(2 + 2 + segLen + 2)
  jpeg[0] = 0xff
  jpeg[1] = 0xd8
  jpeg[2] = 0xff
  jpeg[3] = 0xe1
  new DataView(jpeg.buffer).setUint16(4, segLen, false)
  jpeg.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6)
  jpeg.set(tiffSlice, 12)
  jpeg[jpeg.length - 2] = 0xff
  jpeg[jpeg.length - 1] = 0xd9
  return Buffer.from(jpeg)
}

test.describe('EXIF & GPS Viewer', () => {
  test('is discovered, parses EXIF & GPS locally, highlights coordinates, and stays read-only with zero external requests', async ({ page }) => {
    const externalRequests = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (url.protocol !== 'blob:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
        externalRequests.push(req.url())
      }
    })

    await page.goto('/#/exif-viewer')
    await page.waitForSelector('text=Drop a JPEG photo here or click to browse', { timeout: 10000 })

    // Grant clipboard access so the "Copy coordinates" button can be exercised.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: new URL(page.url()).origin,
    })

    await page.setInputFiles('input[type="file"]', {
      name: 'vacation.jpg',
      mimeType: 'image/jpeg',
      buffer: buildSampleJpegWithExif(),
    })

    await expect(page.getByText('vacation.jpg')).toBeVisible()
    await expect(page.getByText('GPS Location Embedded')).toBeVisible()
    await expect(page.getByText(/28\.6139,\s*77\.209/)).toBeVisible()

    // No external map anchor or link remains; the coordinates are copied locally.
    await expect(page.getByRole('button', { name: 'Copy coordinates' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'View on OpenStreetMap' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Copy coordinates' }).click()
    await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible()
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
    expect(clipboardText).toBe('28.6139, 77.209')

    await expect(page.getByRole('cell', { name: 'Fujifilm' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'X-T5' })).toBeVisible()
    await expect(page.getByRole('cell', { name: '2026:12:25 12:00:00' })).toBeVisible()

    // Metadata tables remain strictly read-only
    await expect(page.getByRole('main').locator('input[type="text"], textarea')).toHaveCount(0)

    expect(externalRequests).toEqual([])
  })

  test('shows a friendly empty state for a JPEG without EXIF metadata', async ({ page }) => {
    await page.goto('/#/exif-viewer')
    await page.waitForSelector('text=Drop a JPEG photo here or click to browse', { timeout: 10000 })

    await page.setInputFiles('input[type="file"]', {
      name: 'clean.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    })

    await expect(page.getByText('No EXIF metadata found')).toBeVisible()
  })

  test('shows a useful error for unsupported formats', async ({ page }) => {
    await page.goto('/#/exif-viewer')
    await page.waitForSelector('text=Drop a JPEG photo here or click to browse', { timeout: 10000 })

    await page.setInputFiles('input[type="file"]', 'e2e/fixtures/ocr-test.png')

    await expect(page.getByText('Could not read EXIF metadata')).toBeVisible()
    await expect(page.getByText(/JPEG APP1\/EXIF metadata only/i)).toBeVisible()
  })
})
