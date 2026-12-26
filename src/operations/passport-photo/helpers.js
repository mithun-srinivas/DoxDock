import { canvasToBlob } from '../../lib/imageCanvas.js'

export const presets = {
  india: ['India · 2 × 2 in', 50.8, 50.8],
  india35: ['India · 35 × 45 mm', 35, 45],
  us: ['US passport · 2 × 2 in', 50.8, 50.8],
  schengen: ['Schengen · 35 × 45 mm', 35, 45],
  mm: ['Custom · millimetres'],
  px: ['Custom · pixels'],
}

export function photoSize(preset, dpi, customWidth, customHeight) {
  const [, w = Number(customWidth), h = Number(customHeight)] = presets[preset]
  const pixels = (value) => (preset === 'px' ? value : Math.round((value * dpi) / 25.4))
  const width = pixels(w)
  const height = pixels(h)
  if (![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= 4096)) return null
  return { width, height }
}

export function sheetLayout({ width, height }, dpi) {
  const cols = Math.floor((4 * dpi) / width)
  const rows = Math.floor((6 * dpi) / height)
  return {
    cols,
    capacity: Math.min(cols * rows, 100),
    left: Math.floor((4 * dpi - cols * width) / 2),
    top: Math.floor((6 * dpi - rows * height) / 2),
  }
}

export function printSheet(photo, dpi, copies) {
  const { cols, capacity, left, top } = sheetLayout(photo, dpi)
  if (!Number.isInteger(copies) || copies < 1 || copies > capacity) throw new Error('Invalid copy count.')
  const sheet = document.createElement('canvas')
  sheet.width = 4 * dpi
  sheet.height = 6 * dpi
  const ctx = sheet.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  for (let i = 0; i < copies; i++) {
    ctx.drawImage(photo, left + (i % cols) * photo.width, top + Math.floor(i / cols) * photo.height)
  }
  return sheet
}

// Canvas encoders typically write 96 DPI. Update both JFIF densities, adding
// the APP0 segment immediately after SOI if the encoder omitted it.
export async function withDpi(jpeg, dpi) {
  const header = new Uint8Array(await jpeg.slice(0, 18).arrayBuffer())
  if (header[0] !== 255 || header[1] !== 216) throw new Error('JPEG encoding failed.')
  const density = [1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255]
  const hasJfif = [255, 224, 0, 16, 74, 70, 73, 70, 0].every((byte, i) => header[i + 2] === byte)
  const parts = hasJfif
    ? [jpeg.slice(0, 13), new Uint8Array(density), jpeg.slice(18)]
    : [new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, ...density, 0, 0]), jpeg.slice(2)]
  return new Blob(parts, { type: 'image/jpeg' })
}

export async function encodePhoto(canvas, dpi) {
  return withDpi(await canvasToBlob(canvas, 'jpeg', 0.96), dpi)
}
