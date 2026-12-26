import { describe, expect, it } from 'vitest'
import {
  dmsToDecimal,
  getOrientationLabel,
  parseExifFromBuffer,
  readExifFromFile,
} from './helpers.js'

/**
 * Handcrafted binary JPEG + TIFF/EXIF builder for deterministic unit tests.
 */
function buildTiffPayload({
  littleEndian = true,
  ifd0Entries = [],
  exifEntries = [],
  gpsEntries = [],
  extraMutator = null,
}) {
  const chunks = []
  const writeU16 = (v) => {
    const b = new Uint8Array(2)
    new DataView(b.buffer).setUint16(0, v, littleEndian)
    return b
  }
  const writeU32 = (v) => {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setUint32(0, v, littleEndian)
    return b
  }
  const writeI32 = (v) => {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setInt32(0, v, littleEndian)
    return b
  }

  // Reserve 8-byte TIFF header
  const header = new Uint8Array(8)
  header[0] = littleEndian ? 0x49 : 0x4d
  header[1] = littleEndian ? 0x49 : 0x4d
  new DataView(header.buffer).setUint16(2, 42, littleEndian)
  new DataView(header.buffer).setUint32(4, 8, littleEndian) // IFD0 starts at 8

  let cursor = 8
  const dataBlocks = []

  const encodeValueBytes = (type, value) => {
    if (type === 2) {
      const str = `${value}\0`
      return new Uint8Array([...str].map((c) => c.charCodeAt(0)))
    }
    if (type === 7) {
      if (typeof value === 'string') {
        return new Uint8Array([...value].map((c) => c.charCodeAt(0)))
      }
      return new Uint8Array(value)
    }
    if (type === 1) {
      const arr = Array.isArray(value) ? value : [value]
      return new Uint8Array(arr)
    }
    if (type === 3) {
      const arr = Array.isArray(value) ? value : [value]
      const out = new Uint8Array(arr.length * 2)
      arr.forEach((n, i) => out.set(writeU16(n), i * 2))
      return out
    }
    if (type === 4) {
      const arr = Array.isArray(value) ? value : [value]
      const out = new Uint8Array(arr.length * 4)
      arr.forEach((n, i) => out.set(writeU32(n), i * 4))
      return out
    }
    if (type === 5) {
      const arr = Array.isArray(value[0]) ? value : [value]
      const out = new Uint8Array(arr.length * 8)
      arr.forEach(([num, den], i) => {
        out.set(writeU32(num), i * 8)
        out.set(writeU32(den), i * 8 + 4)
      })
      return out
    }
    if (type === 9) {
      const arr = Array.isArray(value) ? value : [value]
      const out = new Uint8Array(arr.length * 4)
      arr.forEach((n, i) => out.set(writeI32(n), i * 4))
      return out
    }
    if (type === 10) {
      const arr = Array.isArray(value[0]) ? value : [value]
      const out = new Uint8Array(arr.length * 8)
      arr.forEach(([num, den], i) => {
        out.set(writeI32(num), i * 8)
        out.set(writeI32(den), i * 8 + 4)
      })
      return out
    }
    return new Uint8Array(0)
  }

  const layoutIfd = (entries, startOffset) => {
    const size = 2 + entries.length * 12 + 4
    const buf = new Uint8Array(size)
    const dv = new DataView(buf.buffer)
    dv.setUint16(0, entries.length, littleEndian)
    return { buf, size, startOffset }
  }

  // Clone entries so we can inject ExifIFD / GPSIFD pointers
  const rootEntries = [...ifd0Entries]
  const ifd0Size = 2 + (rootEntries.length + (exifEntries.length ? 1 : 0) + (gpsEntries.length ? 1 : 0)) * 12 + 4
  let nextOffset = 8 + ifd0Size

  let exifOffset = 0
  if (exifEntries.length) {
    exifOffset = nextOffset
    rootEntries.push({ tag: 0x8769, type: 4, count: 1, value: exifOffset })
    nextOffset += 2 + exifEntries.length * 12 + 4
  }

  let gpsOffset = 0
  if (gpsEntries.length) {
    gpsOffset = nextOffset
    rootEntries.push({ tag: 0x8825, type: 4, count: 1, value: gpsOffset })
    nextOffset += 2 + gpsEntries.length * 12 + 4
  }

  cursor = nextOffset

  const populateIfd = (entries, startOffset) => {
    const { buf } = layoutIfd(entries, startOffset)
    const dv = new DataView(buf.buffer)
    entries.forEach((entry, idx) => {
      const pos = 2 + idx * 12
      const bytes = encodeValueBytes(entry.type, entry.value)
      const count = entry.count ?? (entry.type === 2 ? bytes.length : Array.isArray(entry.value) && entry.type !== 5 && entry.type !== 10 ? entry.value.length : entry.type === 5 || entry.type === 10 ? (Array.isArray(entry.value[0]) ? entry.value.length : 1) : bytes.length)
      dv.setUint16(pos, entry.tag, littleEndian)
      dv.setUint16(pos + 2, entry.type, littleEndian)
      dv.setUint32(pos + 4, count, littleEndian)

      if (bytes.length <= 4) {
        buf.set(bytes, pos + 8)
      } else {
        dv.setUint32(pos + 8, cursor, littleEndian)
        dataBlocks.push(bytes)
        cursor += bytes.length
      }
    })
    chunks.push(buf)
  }

  populateIfd(rootEntries, 8)
  if (exifEntries.length) populateIfd(exifEntries, exifOffset)
  if (gpsEntries.length) populateIfd(gpsEntries, gpsOffset)

  const totalLen = cursor
  const tiff = new Uint8Array(totalLen)
  tiff.set(header, 0)
  let writePos = 8
  for (const c of chunks) {
    tiff.set(c, writePos)
    writePos += c.length
  }
  for (const b of dataBlocks) {
    tiff.set(b, writePos)
    writePos += b.length
  }

  if (extraMutator) {
    extraMutator(tiff, { exifOffset, gpsOffset })
  }

  return tiff
}

function wrapJpegWithApp1(tiffBytes) {
  const segLen = 2 + 6 + tiffBytes.length
  const jpeg = new Uint8Array(2 + 2 + segLen + 2)
  // SOI
  jpeg[0] = 0xff
  jpeg[1] = 0xd8
  // APP1
  jpeg[2] = 0xff
  jpeg[3] = 0xe1
  new DataView(jpeg.buffer).setUint16(4, segLen, false)
  // "Exif\0\0"
  jpeg.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6)
  jpeg.set(tiffBytes, 12)
  // EOI
  jpeg[jpeg.length - 2] = 0xff
  jpeg[jpeg.length - 1] = 0xd9
  return jpeg.buffer
}

describe('exif-viewer parser', () => {
  it('parses little-endian TIFF with camera, lens, dates, orientation, and multiple EXIF tags', () => {
    const tiff = buildTiffPayload({
      littleEndian: true,
      ifd0Entries: [
        { tag: 0x010f, type: 2, value: 'Nikon' },
        { tag: 0x0110, type: 2, value: 'Z6 II' },
        { tag: 0x0112, type: 3, count: 1, value: 6 },
        { tag: 0x0132, type: 2, value: '2026:12:25 10:15:30' },
      ],
      exifEntries: [
        { tag: 0x829a, type: 5, count: 1, value: [1, 250] },
        { tag: 0x829d, type: 5, count: 1, value: [28, 10] },
        { tag: 0x8827, type: 3, count: 1, value: 400 },
        { tag: 0x9000, type: 7, count: 4, value: '0232' },
        { tag: 0x9003, type: 2, value: '2026:12:25 10:15:29' },
        { tag: 0x9004, type: 2, value: '2026:12:25 10:15:29' },
        { tag: 0x9204, type: 10, count: 1, value: [-1, 3] },
        { tag: 0x920a, type: 5, count: 1, value: [50, 1] },
        { tag: 0xa433, type: 2, value: 'NIKKOR' },
        { tag: 0xa434, type: 2, value: 'NIKKOR Z 50mm f/1.8 S' },
      ],
    })

    const res = parseExifFromBuffer(wrapJpegWithApp1(tiff))
    expect(res.hasExif).toBe(true)
    expect(res.byteOrder).toBe('II (Little-Endian)')
    expect(res.summary.Make).toBe('Nikon')
    expect(res.summary.Model).toBe('Z6 II')
    expect(res.summary.Orientation).toBe('6 — Rotated 90° CW')
    expect(res.summary.DateTime).toBe('2026:12:25 10:15:30')
    expect(res.summary.DateTimeOriginal).toBe('2026:12:25 10:15:29')
    expect(res.summary.DateTimeDigitized).toBe('2026:12:25 10:15:29')
    expect(res.summary.LensMake).toBe('NIKKOR')
    expect(res.summary.LensModel).toBe('NIKKOR Z 50mm f/1.8 S')
    expect(res.summary.ISOSpeedRatings).toBe('400')
    expect(res.summary.ExifVersion).toBe('0232')
    expect(res.summary.FNumber).toBe('2.8')
    expect(res.summary.ExposureBiasValue).toBe('-0.333333')
  })

  it('parses big-endian (MM) TIFF headers correctly', () => {
    const tiff = buildTiffPayload({
      littleEndian: false,
      ifd0Entries: [
        { tag: 0x010f, type: 2, value: 'Canon' },
        { tag: 0x0110, type: 2, value: 'EOS R5' },
        { tag: 0x0112, type: 3, count: 1, value: 1 },
      ],
    })
    const res = parseExifFromBuffer(wrapJpegWithApp1(tiff))
    expect(res.hasExif).toBe(true)
    expect(res.byteOrder).toBe('MM (Big-Endian)')
    expect(res.summary.Make).toBe('Canon')
    expect(res.summary.Model).toBe('EOS R5')
    expect(res.summary.Orientation).toBe('1 — Normal (0°)')
  })

  it('maps all standard EXIF orientations 1..8', () => {
    for (let i = 1; i <= 8; i += 1) {
      expect(getOrientationLabel(i)).toContain(`${i} —`)
    }
  })

  it('parses GPS latitude, longitude, altitude, and respects N/S/E/W signs', () => {
    // North/East: 28° 36' 50.04" N, 77° 12' 32.4" E, 216.5 m above sea level
    const neTiff = buildTiffPayload({
      littleEndian: true,
      ifd0Entries: [{ tag: 0x010f, type: 2, value: 'Pixel' }],
      gpsEntries: [
        { tag: 0x0001, type: 2, value: 'N' },
        { tag: 0x0002, type: 5, count: 3, value: [[28, 1], [36, 1], [5004, 100]] },
        { tag: 0x0003, type: 2, value: 'E' },
        { tag: 0x0004, type: 5, count: 3, value: [[77, 1], [12, 1], [3240, 100]] },
        { tag: 0x0005, type: 1, count: 1, value: 0 },
        { tag: 0x0006, type: 5, count: 1, value: [433, 2] },
      ],
    })
    const neRes = parseExifFromBuffer(wrapJpegWithApp1(neTiff))
    expect(neRes.gps).not.toBeNull()
    expect(neRes.gps.latitude).toBeCloseTo(28.6139, 4)
    expect(neRes.gps.longitude).toBeCloseTo(77.209, 4)
    expect(neRes.gps.altitude).toBe(216.5)
    expect(neRes.gps.mapUrl).toContain('mlat=28.6139')
    expect(neRes.gps.mapUrl).toContain('mlon=77.209')

    // South/West: 33° 51' 54" S, 151° 12' 36" W, 12m below sea level
    const swTiff = buildTiffPayload({
      littleEndian: false,
      ifd0Entries: [{ tag: 0x010f, type: 2, value: 'Sony' }],
      gpsEntries: [
        { tag: 0x0001, type: 2, value: 'S' },
        { tag: 0x0002, type: 5, count: 3, value: [[33, 1], [51, 1], [54, 1]] },
        { tag: 0x0003, type: 2, value: 'W' },
        { tag: 0x0004, type: 5, count: 3, value: [[151, 1], [12, 1], [36, 1]] },
        { tag: 0x0005, type: 1, count: 1, value: 1 },
        { tag: 0x0006, type: 5, count: 1, value: [12, 1] },
      ],
    })
    const swRes = parseExifFromBuffer(wrapJpegWithApp1(swTiff))
    expect(swRes.gps.latitude).toBeLessThan(0)
    expect(swRes.gps.longitude).toBeLessThan(0)
    expect(swRes.gps.latitude).toBeCloseTo(-33.865, 4)
    expect(swRes.gps.longitude).toBeCloseTo(-151.21, 4)
    expect(swRes.gps.altitude).toBe(-12)
  })

  it('rejects out-of-range GPS values without inventing coordinates', () => {
    expect(dmsToDecimal([95, 0, 0], 'N', true)).toBeNull()
    expect(dmsToDecimal([185, 0, 0], 'E', false)).toBeNull()
    expect(dmsToDecimal([10, 65, 0], 'N', true)).toBeNull()
    expect(dmsToDecimal([Number.NaN, 0, 0], 'N', true)).toBeNull()
  })

  it('handles unknown EXIF tags with hexadecimal identifiers', () => {
    const tiff = buildTiffPayload({
      littleEndian: true,
      ifd0Entries: [{ tag: 0xbeef, type: 4, count: 1, value: 42 }],
    })
    const res = parseExifFromBuffer(wrapJpegWithApp1(tiff))
    expect(res.sections.general[0].name).toBe('Tag 0xBEEF')
    expect(res.sections.general[0].tagHex).toBe('0xBEEF')
    expect(res.sections.general[0].displayValue).toBe('42')
  })

  it('handles zero rational denominators safely without NaN or Infinity', () => {
    const tiff = buildTiffPayload({
      littleEndian: true,
      exifEntries: [{ tag: 0x829a, type: 5, count: 1, value: [1, 0] }],
    })
    const res = parseExifFromBuffer(wrapJpegWithApp1(tiff))
    expect(res.summary.ExposureTime).toBe('1/0')
  })

  it('handles JPEG without EXIF metadata cleanly', () => {
    // Minimal SOI + EOI JPEG
    const bareJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer
    const res = parseExifFromBuffer(bareJpeg)
    expect(res.hasExif).toBe(false)
    expect(res.tags).toEqual([])
    expect(res.gps).toBeNull()
  })

  it('throws a clear error on invalid JPEG signatures', () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer
    expect(() => parseExifFromBuffer(pngBytes)).toThrow(/JPEG/i)
  })

  it('handles truncated APP1 segments safely', () => {
    const truncated = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x40, 0x45, 0x78, 0x69, 0x66]).buffer
    const res = parseExifFromBuffer(truncated)
    expect(res.hasExif).toBe(false)
  })

  it('handles invalid TIFF offsets and cyclic IFD pointers without infinite loops', () => {
    const cyclicTiff = buildTiffPayload({
      littleEndian: true,
      ifd0Entries: [{ tag: 0x010f, type: 2, value: 'LoopCam' }],
      exifEntries: [{ tag: 0x8827, type: 3, count: 1, value: 100 }],
      extraMutator: (tiff) => {
        // Point ExifIFDPointer (entry 1 in IFD0) back to offset 8 (IFD0 itself -> cycle!)
        const dv = new DataView(tiff.buffer)
        const entryCount = dv.getUint16(8, true)
        for (let i = 0; i < entryCount; i += 1) {
          const pos = 8 + 2 + i * 12
          if (dv.getUint16(pos, true) === 0x8769) {
            dv.setUint32(pos + 8, 8, true)
          }
        }
      },
    })
    const res = parseExifFromBuffer(wrapJpegWithApp1(cyclicTiff))
    expect(res.hasExif).toBe(true)
    expect(res.summary.Make).toBe('LoopCam')

    // Invalid out-of-bounds IFD0 offset
    const badOffsetTiff = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0x00])
    const badRes = parseExifFromBuffer(wrapJpegWithApp1(badOffsetTiff))
    expect(badRes.hasExif).toBe(false)
  })

  it('handles malformed TIFF data without unhandled exceptions', () => {
    const badEndian = new Uint8Array([0x00, 0x00, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00])
    expect(() => parseExifFromBuffer(wrapJpegWithApp1(badEndian))).toThrow(/byte order/i)

    const badMagic = new Uint8Array([0x49, 0x49, 0x99, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00])
    expect(() => parseExifFromBuffer(wrapJpegWithApp1(badMagic))).toThrow(/magic/i)
  })

  it('skips entries with unsupported TIFF types without crashing', () => {
    const tiff = buildTiffPayload({
      littleEndian: true,
      ifd0Entries: [
        { tag: 0x010f, type: 2, value: 'Cam' },
        { tag: 0xbeef, type: 99, count: 1, value: 0 },
      ],
    })
    const res = parseExifFromBuffer(wrapJpegWithApp1(tiff))
    expect(res.hasExif).toBe(true)
    expect(res.summary.Make).toBe('Cam')
    expect(res.sections.general.some((e) => e.tag === 0xbeef)).toBe(false)
  })

  it('returns null GPS when longitude field is missing', () => {
    const tiff = buildTiffPayload({
      littleEndian: true,
      ifd0Entries: [{ tag: 0x010f, type: 2, value: 'Cam' }],
      gpsEntries: [
        { tag: 0x0001, type: 2, value: 'N' },
        { tag: 0x0002, type: 5, count: 3, value: [[28, 1], [36, 1], [5004, 100]] },
      ],
    })
    const res = parseExifFromBuffer(wrapJpegWithApp1(tiff))
    expect(res.hasExif).toBe(true)
    expect(res.gps).toBeNull()
    expect(res.summary.Make).toBe('Cam')
  })

  it('handles zero-count metadata entries gracefully', () => {
    const tiff = buildTiffPayload({
      littleEndian: true,
      ifd0Entries: [
        { tag: 0x010f, type: 2, value: 'Cam' },
        { tag: 0xbeef, type: 4, count: 0, value: 0 },
      ],
    })
    const res = parseExifFromBuffer(wrapJpegWithApp1(tiff))
    expect(res.hasExif).toBe(true)
    expect(res.summary.Make).toBe('Cam')
  })

  it('rejects non-JPEG files honestly in readExifFromFile', async () => {
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'test.png', {
      type: 'image/png',
    })
    await expect(readExifFromFile(pngFile)).rejects.toThrow(/JPEG APP1\/EXIF metadata only/i)
  })
})
