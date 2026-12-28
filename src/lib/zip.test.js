import { describe, it, expect } from 'vitest'
import { unzipSync } from 'fflate'
import { zipFiles } from './zip.js'

async function unzipBlob(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer())
  return unzipSync(buf)
}

describe('zipFiles', () => {
  it('keeps both files with unique names and original contents when filenames repeat', async () => {
    const first = new Uint8Array([1, 2, 3, 4])
    const second = new Uint8Array([5, 6, 7, 8, 9])

    const zipBlob = await zipFiles([
      { filename: 'photo-adjusted.jpg', blob: new Blob([first], { type: 'image/jpeg' }) },
      { filename: 'photo-adjusted.jpg', blob: new Blob([second], { type: 'image/jpeg' }) },
    ])

    const unzipped = await unzipBlob(zipBlob)
    expect(Object.keys(unzipped)).toEqual(['photo-adjusted.jpg', 'photo-adjusted-2.jpg'])
    expect(unzipped['photo-adjusted.jpg']).toEqual(first)
    expect(unzipped['photo-adjusted-2.jpg']).toEqual(second)
  })

  it('increments suffix for three or more duplicate filenames', async () => {
    const a = new Uint8Array([10])
    const b = new Uint8Array([20])
    const c = new Uint8Array([30])

    const zipBlob = await zipFiles([
      { filename: 'photo-adjusted.jpg', blob: new Blob([a]) },
      { filename: 'photo-adjusted.jpg', blob: new Blob([b]) },
      { filename: 'photo-adjusted.jpg', blob: new Blob([c]) },
    ])

    const unzipped = await unzipBlob(zipBlob)
    expect(Object.keys(unzipped)).toEqual([
      'photo-adjusted.jpg',
      'photo-adjusted-2.jpg',
      'photo-adjusted-3.jpg',
    ])
    expect(unzipped['photo-adjusted.jpg']).toEqual(a)
    expect(unzipped['photo-adjusted-2.jpg']).toEqual(b)
    expect(unzipped['photo-adjusted-3.jpg']).toEqual(c)
  })

  it('skips already-taken numbered suffixes', async () => {
    const a = new Uint8Array([1])
    const b = new Uint8Array([2])
    const c = new Uint8Array([3])

    const zipBlob = await zipFiles([
      { filename: 'photo.jpg', blob: new Blob([a]) },
      { filename: 'photo-2.jpg', blob: new Blob([b]) },
      { filename: 'photo.jpg', blob: new Blob([c]) },
    ])

    const unzipped = await unzipBlob(zipBlob)
    expect(Object.keys(unzipped)).toEqual(['photo.jpg', 'photo-2.jpg', 'photo-3.jpg'])
    expect(unzipped['photo.jpg']).toEqual(a)
    expect(unzipped['photo-2.jpg']).toEqual(b)
    expect(unzipped['photo-3.jpg']).toEqual(c)
  })

  it('handles duplicate filenames without extensions and dotfiles', async () => {
    const r1 = new Uint8Array([1, 1])
    const r2 = new Uint8Array([2, 2])
    const e1 = new Uint8Array([3, 3])
    const e2 = new Uint8Array([4, 4])

    const zipBlob = await zipFiles([
      { filename: 'README', blob: new Blob([r1]) },
      { filename: 'README', blob: new Blob([r2]) },
      { filename: '.env', blob: new Blob([e1]) },
      { filename: '.env', blob: new Blob([e2]) },
    ])

    const unzipped = await unzipBlob(zipBlob)
    expect(Object.keys(unzipped)).toEqual(['README', 'README-2', '.env', '.env-2'])
    expect(unzipped['README']).toEqual(r1)
    expect(unzipped['README-2']).toEqual(r2)
    expect(unzipped['.env']).toEqual(e1)
    expect(unzipped['.env-2']).toEqual(e2)
  })
})
