import { canvasToBlob, dimsOf } from '../../lib/imageCanvas.js'

export function getImageBorderDimensions(width, height, borderWidth, padding = 0) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('The image has invalid dimensions.')
  }

  if (!Number.isFinite(borderWidth) || borderWidth < 0 || borderWidth > 200) {
    throw new Error('Border width must be between 0 and 200 pixels.')
  }

  if (!Number.isFinite(padding) || padding < 0 || padding > 200) {
    throw new Error('Padding must be between 0 and 200 pixels.')
  }

  const inset = borderWidth + padding

  return {
    width: width + inset * 2,
    height: height + inset * 2,
    inset,
  }
}

export function drawImageBorder(bitmap, options = {}) {
  if (!bitmap) {
    throw new Error('An image is required.')
  }

  const { width, height } = dimsOf(bitmap)
  const borderWidth = options.borderWidth ?? 10
  const padding = options.padding ?? 0
  const color = options.color ?? '#000000'

  const dimensions = getImageBorderDimensions(width, height, borderWidth, padding)

  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
    throw new Error('Choose a valid border colour.')
  }

  const canvas = document.createElement('canvas')
  canvas.width = dimensions.width
  canvas.height = dimensions.height

  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error('Could not create an export canvas.')
  }

  ctx.fillStyle = color
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.drawImage(bitmap, dimensions.inset, dimensions.inset, width, height)

  return canvas
}

export async function renderImageBorder(bitmap, options = {}) {
  const canvas = drawImageBorder(bitmap, options)
  const blob = await canvasToBlob(canvas, 'png')

  return blob
}
