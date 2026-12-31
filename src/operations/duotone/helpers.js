import { canvasToBlob, decode, dimsOf, drawToCanvas } from '../../lib/imageCanvas.js'
import { outName } from '../../lib/imageFormat.js'

export function hexToRgb(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) {
    throw new Error('Expected a colour in #RRGGBB format.')
  }
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
}

/** Map BT.601 luminance to a colour ramp without changing the source RGBA buffer. */
export function applyDuotone(data, shadow, highlight) {
  const [r, g, b] = hexToRgb(shadow)
  const [endR, endG, endB] = hexToRgb(highlight)
  const output = new Uint8ClampedArray(data.length)
  for (let i = 0; i < data.length; i += 4) {
    const t = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
    output[i] = Math.round(r + (endR - r) * t)
    output[i + 1] = Math.round(g + (endG - g) * t)
    output[i + 2] = Math.round(b + (endB - b) * t)
    output[i + 3] = data[i + 3]
  }
  return output
}

async function readCanvas(file, maxSide = Infinity) {
  const bitmap = await decode(file)
  try {
    const { width, height } = dimsOf(bitmap)
    const scale = Math.min(1, maxSide / Math.max(width, height))
    return drawToCanvas(bitmap, { width: width * scale, height: height * scale })
  } finally {
    bitmap.close?.()
  }
}

// Keep only a small, unfiltered copy in memory while the user adjusts the colours.
export async function loadPreview(file) {
  const canvas = await readCanvas(file, 960)
  return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
}

export async function exportDuotone(file, shadow, highlight, onProgress) {
  const canvas = await readCanvas(file)
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')

  // Work in strips to bound temporary pixel buffers and let the UI update between them.
  const rows = Math.max(1, Math.floor(512_000 / width))
  for (let y = 0; y < height; y += rows) {
    const count = Math.min(rows, height - y)
    const pixels = ctx.getImageData(0, y, width, count)
    const output = applyDuotone(pixels.data, shadow, highlight)
    ctx.putImageData(new ImageData(output, width, count), 0, y)
    onProgress?.((y + count) / height)
    if (y + count < height) await new Promise((resolve) => setTimeout(resolve, 0))
  }

  const blob = await canvasToBlob(canvas, 'png')
  return { blob, filename: outName(file.name, 'png', '-duotone') }
}
