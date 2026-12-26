// Lightweight, 100% client-side JPEG APP1/EXIF parser using ArrayBuffer + DataView.
// Supports little-endian (II) and big-endian (MM) TIFF headers, IFD0, ExifIFD, and GPS IFD.

const TYPE_SIZES = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  6: 1, // SBYTE
  7: 1, // UNDEFINED
  8: 2, // SSHORT
  9: 4, // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
}

const ORIENTATION_LABELS = {
  1: '1 — Normal (0°)',
  2: '2 — Mirrored horizontally',
  3: '3 — Rotated 180°',
  4: '4 — Mirrored vertically',
  5: '5 — Mirrored horizontally & rotated 270° CW',
  6: '6 — Rotated 90° CW',
  7: '7 — Mirrored horizontally & rotated 90° CW',
  8: '8 — Rotated 270° CW',
}

export const IFD0_TAGS = {
  0x010e: 'ImageDescription',
  0x010f: 'Make',
  0x0110: 'Model',
  0x0112: 'Orientation',
  0x011a: 'XResolution',
  0x011b: 'YResolution',
  0x0128: 'ResolutionUnit',
  0x0131: 'Software',
  0x0132: 'DateTime',
  0x013b: 'Artist',
  0x0213: 'YCbCrPositioning',
  0x8298: 'Copyright',
  0x8769: 'ExifIFDPointer',
  0x8825: 'GPSInfoIFDPointer',
}

export const EXIF_TAGS = {
  0x829a: 'ExposureTime',
  0x829d: 'FNumber',
  0x8822: 'ExposureProgram',
  0x8827: 'ISOSpeedRatings',
  0x9000: 'ExifVersion',
  0x9003: 'DateTimeOriginal',
  0x9004: 'DateTimeDigitized',
  0x9101: 'ComponentsConfiguration',
  0x9201: 'ShutterSpeedValue',
  0x9202: 'ApertureValue',
  0x9203: 'BrightnessValue',
  0x9204: 'ExposureBiasValue',
  0x9205: 'MaxApertureValue',
  0x9207: 'MeteringMode',
  0x9208: 'LightSource',
  0x9209: 'Flash',
  0x920a: 'FocalLength',
  0x927c: 'MakerNote',
  0x9286: 'UserComment',
  0xa000: 'FlashpixVersion',
  0xa001: 'ColorSpace',
  0xa002: 'PixelXDimension',
  0xa003: 'PixelYDimension',
  0xa20e: 'FocalPlaneXResolution',
  0xa20f: 'FocalPlaneYResolution',
  0xa210: 'FocalPlaneResolutionUnit',
  0xa401: 'CustomRendered',
  0xa402: 'ExposureMode',
  0xa403: 'WhiteBalance',
  0xa404: 'DigitalZoomRatio',
  0xa405: 'FocalLengthIn35mmFilm',
  0xa406: 'SceneCaptureType',
  0xa430: 'CameraOwnerName',
  0xa431: 'BodySerialNumber',
  0xa432: 'LensSpecification',
  0xa433: 'LensMake',
  0xa434: 'LensModel',
  0xa435: 'LensSerialNumber',
}

export const GPS_TAGS = {
  0x0000: 'GPSVersionID',
  0x0001: 'GPSLatitudeRef',
  0x0002: 'GPSLatitude',
  0x0003: 'GPSLongitudeRef',
  0x0004: 'GPSLongitude',
  0x0005: 'GPSAltitudeRef',
  0x0006: 'GPSAltitude',
  0x0007: 'GPSTimeStamp',
  0x0008: 'GPSSatellites',
  0x0009: 'GPSStatus',
  0x000a: 'GPSMeasureMode',
  0x000b: 'GPSDOP',
  0x000c: 'GPSSpeedRef',
  0x000d: 'GPSSpeed',
  0x000e: 'GPSTrackRef',
  0x000f: 'GPSTrack',
  0x0010: 'GPSImgDirectionRef',
  0x0011: 'GPSImgDirection',
  0x0012: 'GPSMapDatum',
  0x001d: 'GPSDateStamp',
  0x001f: 'GPSHPositioningError',
}

const MAX_IFD_ENTRIES = 512
const MAX_VALUE_COUNT = 65536

export function formatTagHex(tag) {
  return `0x${tag.toString(16).toUpperCase().padStart(4, '0')}`
}

export function getOrientationLabel(value) {
  const num = Number(value)
  return ORIENTATION_LABELS[num] || (Number.isFinite(num) ? `${num}` : String(value))
}

function readAscii(view, offset, count) {
  let out = ''
  const end = Math.min(view.byteLength, offset + count)
  for (let i = offset; i < end; i += 1) {
    const code = view.getUint8(i)
    if (code === 0) break
    out += String.fromCharCode(code)
  }
  return out.trim()
}

function readUndefined(view, offset, count) {
  const len = Math.min(count, view.byteLength - offset)
  if (len <= 0) return ''
  // Handle ExifVersion / FlashpixVersion or ASCII-encoded UserComment cleanly
  const bytes = []
  let printable = true
  for (let i = 0; i < len; i += 1) {
    const b = view.getUint8(offset + i)
    bytes.push(b)
    if (b !== 0 && (b < 0x20 || b > 0x7e)) {
      printable = false
    }
  }
  if (printable) {
    return bytes
      .filter((b) => b !== 0)
      .map((b) => String.fromCharCode(b))
      .join('')
      .trim()
  }
  const preview = bytes
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ')
  return len > 16 ? `${preview}… (${len} bytes)` : preview
}

function readTagValue(view, type, count, valueOffset, littleEndian) {
  if (type === 2) {
    return readAscii(view, valueOffset, count)
  }
  if (type === 7) {
    return readUndefined(view, valueOffset, count)
  }

  const size = TYPE_SIZES[type]
  if (!size) return null

  const values = []
  for (let i = 0; i < count; i += 1) {
    const pos = valueOffset + i * size
    if (pos + size > view.byteLength) break
    switch (type) {
      case 1:
        values.push(view.getUint8(pos))
        break
      case 3:
        values.push(view.getUint16(pos, littleEndian))
        break
      case 4:
        values.push(view.getUint32(pos, littleEndian))
        break
      case 5: {
        const num = view.getUint32(pos, littleEndian)
        const den = view.getUint32(pos + 4, littleEndian)
        values.push(den === 0 ? { numerator: num, denominator: 0, value: null } : num / den)
        break
      }
      case 6:
        values.push(view.getInt8(pos))
        break
      case 8:
        values.push(view.getInt16(pos, littleEndian))
        break
      case 9:
        values.push(view.getInt32(pos, littleEndian))
        break
      case 10: {
        const num = view.getInt32(pos, littleEndian)
        const den = view.getInt32(pos + 4, littleEndian)
        values.push(den === 0 ? { numerator: num, denominator: 0, value: null } : num / den)
        break
      }
      case 11:
        values.push(view.getFloat32(pos, littleEndian))
        break
      case 12:
        values.push(view.getFloat64(pos, littleEndian))
        break
      default:
        break
    }
  }

  return count === 1 ? values[0] ?? null : values
}

function formatTagValue(tagName, value) {
  if (value == null || value === '') return ''
  if (tagName === 'Orientation') return getOrientationLabel(value)
  if (tagName === 'GPSAltitudeRef') {
    const n = Number(value)
    if (n === 0) return '0 — Above sea level'
    if (n === 1) return '1 — Below sea level'
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (item && typeof item === 'object' && 'denominator' in item) {
          return `${item.numerator}/${item.denominator}`
        }
        return typeof item === 'number' && !Number.isInteger(item)
          ? Number(item.toFixed(6)).toString()
          : String(item)
      })
      .join(', ')
  }
  if (typeof value === 'object' && 'denominator' in value) {
    return `${value.numerator}/${value.denominator}`
  }
  if (typeof value === 'number' && !Number.isInteger(value)) {
    return Number(value.toFixed(6)).toString()
  }
  return String(value)
}

function readIfd({
  view,
  tiffStart,
  tiffEnd,
  ifdRelOffset,
  littleEndian,
  tagMap,
  ifdName,
  visitedIfds,
}) {
  const ifdAbs = tiffStart + ifdRelOffset
  if (ifdRelOffset < 0 || ifdAbs + 2 > tiffEnd) {
    return { entries: [], nextIfdOffset: 0 }
  }
  if (visitedIfds.has(ifdAbs)) {
    return { entries: [], nextIfdOffset: 0 }
  }
  visitedIfds.add(ifdAbs)

  const rawCount = view.getUint16(ifdAbs, littleEndian)
  const entryCount = Math.min(rawCount, MAX_IFD_ENTRIES)
  const entries = []

  for (let i = 0; i < entryCount; i += 1) {
    const entryOffset = ifdAbs + 2 + i * 12
    if (entryOffset + 12 > tiffEnd) break

    const tag = view.getUint16(entryOffset, littleEndian)
    const type = view.getUint16(entryOffset + 2, littleEndian)
    const count = view.getUint32(entryOffset + 4, littleEndian)
    const typeSize = TYPE_SIZES[type]

    if (!typeSize || count > MAX_VALUE_COUNT) continue

    const byteSize = count * typeSize
    let valueOffset
    if (byteSize <= 4) {
      valueOffset = entryOffset + 8
    } else {
      const relOffset = view.getUint32(entryOffset + 8, littleEndian)
      const absOffset = tiffStart + relOffset
      if (relOffset < 0 || absOffset < tiffStart || absOffset + byteSize > tiffEnd) {
        continue
      }
      valueOffset = absOffset
    }

    const rawValue = readTagValue(view, type, count, valueOffset, littleEndian)
    const name = tagMap[tag] || `Tag ${formatTagHex(tag)}`
    const displayValue = formatTagValue(name, rawValue)

    entries.push({
      tag,
      tagHex: formatTagHex(tag),
      name,
      ifd: ifdName,
      rawValue,
      displayValue,
    })
  }

  const nextOffsetPos = ifdAbs + 2 + rawCount * 12
  let nextIfdOffset = 0
  if (nextOffsetPos + 4 <= tiffEnd) {
    nextIfdOffset = view.getUint32(nextOffsetPos, littleEndian)
  }

  return { entries, nextIfdOffset }
}

/**
 * Convert GPS DMS rational values ([deg, min, sec]) and reference ('N'|'S'|'E'|'W')
 * into decimal degrees. Returns null if values are invalid or out of range.
 */
export function dmsToDecimal(dms, ref, isLatitude) {
  if (!Array.isArray(dms) || dms.length < 3) return null
  const [d, m, s] = dms
  if (
    typeof d !== 'number' ||
    typeof m !== 'number' ||
    typeof s !== 'number' ||
    !Number.isFinite(d) ||
    !Number.isFinite(m) ||
    !Number.isFinite(s)
  ) {
    return null
  }
  if (d < 0 || m < 0 || m >= 60 || s < 0 || s >= 60) {
    return null
  }

  let decimal = d + m / 60 + s / 3600
  const normRef = typeof ref === 'string' ? ref.trim().toUpperCase() : ''
  if (normRef === 'S' || normRef === 'W') {
    decimal = -decimal
  }

  const maxAbs = isLatitude ? 90 : 180
  if (Math.abs(decimal) > maxAbs) return null

  return Number(decimal.toFixed(6))
}

function buildGpsSummary(gpsEntries) {
  const byName = new Map(gpsEntries.map((e) => [e.name, e.rawValue]))
  const lat = dmsToDecimal(byName.get('GPSLatitude'), byName.get('GPSLatitudeRef'), true)
  const lon = dmsToDecimal(byName.get('GPSLongitude'), byName.get('GPSLongitudeRef'), false)

  const rawAlt = byName.get('GPSAltitude')
  const altRef = byName.get('GPSAltitudeRef')
  let altitude = null
  if (typeof rawAlt === 'number' && Number.isFinite(rawAlt)) {
    altitude = Number((Number(altRef) === 1 ? -rawAlt : rawAlt).toFixed(2))
  }

  if (lat === null || lon === null) {
    return null
  }

  return {
    latitude: lat,
    longitude: lon,
    latitudeRef: byName.get('GPSLatitudeRef') || (lat >= 0 ? 'N' : 'S'),
    longitudeRef: byName.get('GPSLongitudeRef') || (lon >= 0 ? 'E' : 'W'),
    altitude,
    altitudeRef: altRef ?? null,
    mapUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`,
  }
}

/**
 * Parse EXIF & GPS metadata from a JPEG ArrayBuffer / Uint8Array.
 * Safe against truncated segments, invalid TIFF offsets, cyclic IFD pointers,
 * and zero rational denominators.
 *
 * @param {ArrayBuffer|ArrayBufferView} input
 */
export function parseExifFromBuffer(input) {
  const buffer = ArrayBuffer.isView(input)
    ? input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength)
    : input

  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 2) {
    throw new Error('Invalid file: empty or unreadable buffer.')
  }

  const view = new DataView(buffer)
  if (view.getUint8(0) !== 0xff || view.getUint8(1) !== 0xd8) {
    throw new Error('Unsupported or invalid file: expected a JPEG image (SOI marker 0xFFD8 not found).')
  }

  let offset = 2
  let tiffInfo = null

  while (offset < view.byteLength) {
    if (view.getUint8(offset) !== 0xff) {
      break
    }
    while (offset < view.byteLength && view.getUint8(offset) === 0xff) {
      offset += 1
    }
    if (offset >= view.byteLength) break

    const marker = view.getUint8(offset)
    offset += 1

    // EOI or SOS (entropy-coded scan data follows)
    if (marker === 0xd9 || marker === 0xda) break
    // Standalone markers with no length field
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue
    }

    if (offset + 2 > view.byteLength) break
    const segLen = view.getUint16(offset, false)
    if (segLen < 2 || offset + segLen > view.byteLength) {
      break
    }

    // APP1 marker (0xE1) with "Exif\0\0"
    if (marker === 0xe1 && segLen >= 16) {
      const hasExifHeader =
        view.getUint8(offset + 2) === 0x45 &&
        view.getUint8(offset + 3) === 0x78 &&
        view.getUint8(offset + 4) === 0x69 &&
        view.getUint8(offset + 5) === 0x66 &&
        view.getUint8(offset + 6) === 0x00 &&
        view.getUint8(offset + 7) === 0x00

      if (hasExifHeader) {
        tiffInfo = {
          tiffStart: offset + 8,
          tiffEnd: offset + segLen,
        }
        break
      }
    }

    offset += segLen
  }

  if (!tiffInfo) {
    return {
      hasExif: false,
      tags: [],
      sections: { general: [], camera: [], gps: [] },
      summary: {},
      gps: null,
    }
  }

  const { tiffStart, tiffEnd } = tiffInfo
  if (tiffStart + 8 > tiffEnd) {
    return {
      hasExif: false,
      tags: [],
      sections: { general: [], camera: [], gps: [] },
      summary: {},
      gps: null,
    }
  }

  const byteOrder = view.getUint16(tiffStart, false)
  let littleEndian
  if (byteOrder === 0x4949) {
    littleEndian = true
  } else if (byteOrder === 0x4d4d) {
    littleEndian = false
  } else {
    throw new Error('Malformed EXIF TIFF header: invalid byte order marker.')
  }

  const magic = view.getUint16(tiffStart + 2, littleEndian)
  if (magic !== 42) {
    throw new Error('Malformed EXIF TIFF header: invalid TIFF magic number.')
  }

  const ifd0RelOffset = view.getUint32(tiffStart + 4, littleEndian)
  const visitedIfds = new Set()

  const ifd0 = readIfd({
    view,
    tiffStart,
    tiffEnd,
    ifdRelOffset: ifd0RelOffset,
    littleEndian,
    tagMap: IFD0_TAGS,
    ifdName: 'IFD0',
    visitedIfds,
  })

  const exifPtrEntry = ifd0.entries.find((e) => e.tag === 0x8769)
  const gpsPtrEntry = ifd0.entries.find((e) => e.tag === 0x8825)

  const exifIfd =
    exifPtrEntry && typeof exifPtrEntry.rawValue === 'number'
      ? readIfd({
          view,
          tiffStart,
          tiffEnd,
          ifdRelOffset: exifPtrEntry.rawValue,
          littleEndian,
          tagMap: EXIF_TAGS,
          ifdName: 'ExifIFD',
          visitedIfds,
        })
      : { entries: [] }

  const gpsIfd =
    gpsPtrEntry && typeof gpsPtrEntry.rawValue === 'number'
      ? readIfd({
          view,
          tiffStart,
          tiffEnd,
          ifdRelOffset: gpsPtrEntry.rawValue,
          littleEndian,
          tagMap: GPS_TAGS,
          ifdName: 'GPS',
          visitedIfds,
        })
      : { entries: [] }

  const general = ifd0.entries.filter((e) => e.tag !== 0x8769 && e.tag !== 0x8825)
  const camera = exifIfd.entries
  const gpsEntries = gpsIfd.entries
  const allTags = [...general, ...camera, ...gpsEntries]

  const summary = {}
  for (const entry of allTags) {
    if (!(entry.name in summary) && entry.displayValue !== '') {
      summary[entry.name] = entry.displayValue
    }
  }

  const gps = buildGpsSummary(gpsEntries)

  return {
    hasExif: allTags.length > 0,
    byteOrder: littleEndian ? 'II (Little-Endian)' : 'MM (Big-Endian)',
    tags: allTags,
    sections: {
      general,
      camera,
      gps: gpsEntries,
    },
    summary,
    gps,
  }
}

/**
 * Read a user-selected File and parse its JPEG EXIF & GPS metadata locally.
 * @param {File} file
 * @param {(value: number, message?: string) => void} [onProgress]
 */
export async function readExifFromFile(file, onProgress) {
  if (!file) {
    throw new Error('Please select a JPEG image first.')
  }

  const isJpegMime = /jpe?g/i.test(file.type || '')
  const isJpegExt = /\.jpe?g$/i.test(file.name || '')
  if (file.type && !isJpegMime && !isJpegExt) {
    throw new Error(
      `Unsupported format (${file.type}). This tool parses JPEG APP1/EXIF metadata only — PNG, WebP, HEIC, and AVIF are not supported.`,
    )
  }

  onProgress?.(0.3, 'Reading JPEG bytes…')
  const buffer = await file.arrayBuffer()

  onProgress?.(0.75, 'Parsing EXIF & GPS tags…')
  const parsed = parseExifFromBuffer(buffer)

  onProgress?.(1, 'Done')
  return {
    ...parsed,
    fileName: file.name,
    fileSize: file.size,
  }
}
