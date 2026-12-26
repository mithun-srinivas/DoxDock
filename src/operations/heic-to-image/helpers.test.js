import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { convertHeicBatch, decodeHeicPixels, uniqueFilename } from './helpers.js'

describe('heic-to-image helpers', () => {
  it('deduplicates colliding output filenames in a batch', () => {
    const used = new Set()
    expect(uniqueFilename('photo.jpg', used)).toBe('photo.jpg')
    expect(uniqueFilename('photo.jpg', used)).toBe('photo-2.jpg')
    expect(uniqueFilename('photo.jpg', used)).toBe('photo-3.jpg')
  })

  it('rejects empty batch or unsupported output format', async () => {
    await expect(convertHeicBatch([], { format: 'jpeg' })).rejects.toThrow(/at least one/i)
    const fakeFile = new File([new Uint8Array([1, 2, 3])], 'sample.heic', { type: 'image/heic' })
    await expect(convertHeicBatch([fakeFile], { format: 'gif' })).rejects.toThrow(/unsupported/i)
  })

  it('rejects empty or invalid HEIC input gracefully', async () => {
    const empty = new File([], 'empty.heic', { type: 'image/heic' })
    await expect(decodeHeicPixels(empty)).rejects.toThrow(/empty/i)

    const invalid = new File([new Uint8Array([0, 1, 2, 3, 4, 5])], 'bad.heic', { type: 'image/heic' })
    await expect(decodeHeicPixels(invalid)).rejects.toThrow(/decode|no image/i)
  })

  it('decodes a real HEIC image into 64x64 RGBA pixels', async () => {
    const fixtureUrl = new URL('../../../e2e/fixtures/gradient-64.heic', import.meta.url)
    const buf = fs.readFileSync(fixtureUrl)
    const file = new File([buf], 'gradient-64.heic', { type: 'image/heic' })

    const decoded = await decodeHeicPixels(file)
    expect(decoded.width).toBe(64)
    expect(decoded.height).toBe(64)
    expect(decoded.data).toBeInstanceOf(Uint8ClampedArray)
    expect(decoded.data.length).toBe(64 * 64 * 4)
  })
})
