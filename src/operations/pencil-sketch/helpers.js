import { decode, dimsOf, canvasToBlob } from '../../lib/imageCanvas.js'
import { outName } from '../../lib/imageFormat.js'

export const DEFAULT_THRESHOLD = 20
export const DEFAULT_INTENSITY = 1.0
export const MIN_THRESHOLD = 0
export const MAX_THRESHOLD = 255
export const MIN_INTENSITY = 0.2
export const MAX_INTENSITY = 3.0

// Guard against browser canvas OOM on huge images.
export const MAX_DIMENSION = 10000
export const MAX_PIXELS = 25_000_000

const yieldToUI = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * Validate dimensions, pixel buffer length, and filter parameters.
 */
export function validateSketchInput(data, width, height, options = {}) {
  if (!data || typeof data.length !== 'number') {
    throw new Error('Pixel data must be a valid RGBA array.')
  }
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new Error('Image dimensions must be positive integers.')
  }
  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    throw new Error(
      `Image dimensions (${width}×${height}) exceed the safe browser processing limit.`,
    )
  }
  const expectedLength = width * height * 4
  if (data.length !== expectedLength) {
    throw new Error(
      `Pixel array length (${data.length}) does not match ${width}×${height} RGBA (${expectedLength}).`,
    )
  }

  const threshold = options.threshold ?? DEFAULT_THRESHOLD
  const intensity = options.intensity ?? DEFAULT_INTENSITY

  if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < MIN_THRESHOLD || threshold > MAX_THRESHOLD) {
    throw new Error(`Threshold must be a finite number between ${MIN_THRESHOLD} and ${MAX_THRESHOLD}.`)
  }
  if (typeof intensity !== 'number' || !Number.isFinite(intensity) || intensity < MIN_INTENSITY || intensity > MAX_INTENSITY) {
    throw new Error(`Intensity must be a finite number between ${MIN_INTENSITY} and ${MAX_INTENSITY}.`)
  }

  return { threshold, intensity }
}

/**
 * Compute grayscale luminance (ITU-R BT.601) for every pixel in an RGBA buffer.
 * @param {Uint8ClampedArray|Uint8Array} data
 * @param {number} width
 * @param {number} height
 * @returns {Float32Array}
 */
export function toLuminance(data, width, height) {
  const count = width * height
  const lum = new Float32Array(count)
  for (let i = 0, p = 0; i < count; i += 1, p += 4) {
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]
  }
  return lum
}

/**
 * Apply a Sobel edge-detection pencil-sketch filter to an RGBA pixel buffer.
 * Does not mutate the input array. Preserves dimensions and alpha channel.
 *
 * Sobel kernels:
 *   Gx = [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]]
 *   Gy = [[-1, -2, -1], [0, 0, 0], [1, 2, 1]]
 *   magnitude = sqrt(gx * gx + gy * gy)
 *
 * @param {Uint8ClampedArray|Uint8Array} data
 * @param {number} width
 * @param {number} height
 * @param {{ threshold?: number, intensity?: number }} [options]
 * @returns {Uint8ClampedArray}
 */
export function applyPencilSketch(data, width, height, options = {}) {
  const { threshold, intensity } = validateSketchInput(data, width, height, options)
  const lum = toLuminance(data, width, height)
  const out = new Uint8ClampedArray(data.length)

  for (let y = 0; y < height; y += 1) {
    const yPrev = y > 0 ? y - 1 : 0
    const yNext = y < height - 1 ? y + 1 : height - 1
    const rowPrev = yPrev * width
    const rowCurr = y * width
    const rowNext = yNext * width

    for (let x = 0; x < width; x += 1) {
      const xPrev = x > 0 ? x - 1 : 0
      const xNext = x < width - 1 ? x + 1 : width - 1

      const tl = lum[rowPrev + xPrev]
      const tc = lum[rowPrev + x]
      const tr = lum[rowPrev + xNext]
      const ml = lum[rowCurr + xPrev]
      const mr = lum[rowCurr + xNext]
      const bl = lum[rowNext + xPrev]
      const bc = lum[rowNext + x]
      const br = lum[rowNext + xNext]

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br
      const magnitude = Math.sqrt(gx * gx + gy * gy)

      const edge = magnitude < threshold ? 0 : Math.min(255, Math.round(magnitude * intensity))
      const sketch = 255 - edge

      const idx = (rowCurr + x) * 4
      out[idx] = sketch
      out[idx + 1] = sketch
      out[idx + 2] = sketch
      out[idx + 3] = data[idx + 3]
    }
  }

  return out
}

/**
 * Decode an image file, apply the pencil-sketch filter on a local canvas,
 * and encode the result as a PNG Blob.
 *
 * @param {File} file
 * @param {{ threshold?: number, intensity?: number }} [opts]
 * @param {(value: number, message?: string) => void} [onProgress]
 */
export async function generatePencilSketch(file, opts = {}, onProgress) {
  if (!file) {
    throw new Error('Please select an image file first.')
  }
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Unsupported file type. Please choose a JPEG, PNG, WebP, or AVIF image.')
  }

  onProgress?.(0.15, 'Decoding image…')
  let bitmap = null
  try {
    bitmap = await decode(file)
    const { width, height } = dimsOf(bitmap)

    if (!width || !height || width <= 0 || height <= 0) {
      throw new Error('Invalid image dimensions.')
    }
    if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
      throw new Error(
        `Image dimensions (${width}×${height}) are too large to process safely in the browser.`,
      )
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.')
    }

    ctx.drawImage(bitmap, 0, 0)
    bitmap.close?.()
    bitmap = null

    onProgress?.(0.45, 'Detecting edges…')
    await yieldToUI()

    const imageData = ctx.getImageData(0, 0, width, height)
    const sketchPixels = applyPencilSketch(imageData.data, width, height, opts)
    const outImageData = new ImageData(sketchPixels, width, height)
    ctx.putImageData(outImageData, 0, 0)

    onProgress?.(0.85, 'Encoding PNG…')
    const blob = await canvasToBlob(canvas, 'png')

    onProgress?.(1, 'Done')
    return {
      blob,
      filename: outName(file.name || 'image', 'png', '-sketch'),
      before: file.size,
      after: blob.size,
      width,
      height,
    }
  } finally {
    bitmap?.close?.()
  }
}
