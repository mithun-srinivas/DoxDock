import { expect, it, vi } from 'vitest'
import { photoSize, printSheet, sheetLayout, withDpi } from './helpers.js'

it('rounds physical dimensions once and leaves pixel inputs unchanged', () => {
  for (const id of ['india', 'us']) expect(photoSize(id, 300)).toEqual({ width: 600, height: 600 })
  for (const id of ['india35', 'schengen']) expect(photoSize(id, 300)).toEqual({ width: 413, height: 531 })
  expect(photoSize('mm', 600, '35', '45')).toEqual({ width: 827, height: 1063 })
  expect(photoSize('px', 600, '350', '450')).toEqual({ width: 350, height: 450 })
  for (const n of ['', -1, 1.5, 4097]) expect(photoSize('px', 300, n, 100)).toBeNull()
})

it('fits whole photos on a 4 × 6 sheet without resizing', () => {
  for (const dpi of [300, 600]) {
    expect(sheetLayout(photoSize('us', dpi), dpi)).toEqual({ cols: 2, capacity: 6, left: 0, top: 0 })
  }
  expect(sheetLayout(photoSize('schengen', 300), 300)).toEqual({ cols: 2, capacity: 6, left: 187, top: 103 })
  expect(sheetLayout({ width: 1201, height: 600 }, 300).capacity).toBe(0)
})

it('inserts or updates a single JFIF segment with matching inch densities', async () => {
  const jpeg = new Blob([new Uint8Array([255, 216, 255, 217])])
  const first = await withDpi(jpeg, 300)
  const second = await withDpi(first, 600)
  for (const [blob, dpi] of [
    [first, 300],
    [second, 600],
  ]) {
    const view = new DataView(await blob.arrayBuffer())
    expect(view.byteLength).toBe(22)
    expect(view.getUint8(13)).toBe(1)
    expect(view.getUint16(14)).toBe(dpi)
    expect(view.getUint16(16)).toBe(dpi)
    expect(view.getUint16(20)).toBe(0xffd9)
  }
})

it('places only the requested copies at native size across rows', () => {
  const drawImage = vi.fn()
  const ctx = { drawImage, fillRect: vi.fn() }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  try {
    const photo = photoSize('schengen', 300)
    expect(printSheet(photo, 300, 3)).toMatchObject({ width: 1200, height: 1800 })
    expect(drawImage.mock.calls).toEqual([
      [photo, 187, 103],
      [photo, 600, 103],
      [photo, 187, 634],
    ])
    expect(() => printSheet(photo, 300, 7)).toThrow('Invalid copy count')
  } finally {
    vi.unstubAllGlobals()
  }
})
