import { it, expect } from 'vitest'

import { describe, readExif } from './helpers.js'
it('flags zero coordinates, partial GPS tags and empty photos', () => {
  expect(describe().entries).toEqual([])
  expect(describe({ Model: 'ABC' }).gps).toBe(false)
  expect(describe({ latitude: 0, longitude: 0 }).coordinates).toBe('0, 0')
  expect(describe({ GPSLatitudeRef: 'N' }).gps).toBe(true)
})

// Minimal little-endian TIFF with a GPS directory. Coordinates are synthetic.
it('reads a GPS directory with a southern latitude and eastern longitude', async () => {
  const bytes = new Uint8Array(128)
  const view = new DataView(bytes.buffer)
  const short = (at, n) => view.setUint16(at, n, true)
  const long = (at, n) => view.setUint32(at, n, true)
  function entry(at, tag, type, count, value) {
    short(at, tag)
    short(at + 2, type)
    long(at + 4, count)
    long(at + 8, value)
  }
  short(0, 0x4949)
  short(2, 42)
  long(4, 8)
  short(8, 1)
  entry(10, 0x8825, 4, 1, 26)
  short(26, 4)
  entry(28, 1, 2, 2, 83)
  entry(40, 2, 5, 3, 80)
  entry(52, 3, 2, 2, 69)
  entry(64, 4, 5, 3, 104)
  ;[10, 30, 0, 20, 15, 0].forEach((n, i) => {
    long(80 + i * 8, n)
    long(84 + i * 8, 1)
  })
  const result = await readExif(new Blob([bytes]))
  expect(result.coordinates).toBe('-10.5, 20.25')
})
