export function integer(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(label + ' must be a whole number from ' + min + ' to ' + max + '.')
  return value
}

export function checkSize(width, height) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 32767 ||
    height > 32767 ||
    width * height > 32000000
  )
    throw new Error(
      'Image too large or invalid. Use smaller dimensions (up to 32 megapixels and 32,767 px per side).',
    )
}

export function surface(width, height, color) {
  checkSize(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable. Try a smaller image.')
  if (color) {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
  }
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

export function luminance(data, i) {
  return (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000
}

export function filterPixels(image, filter) {
  const ctx = surface(image.width, image.height)
  ctx.drawImage(image, 0, 0)
  const pixels = ctx.getImageData(0, 0, image.width, image.height)
  filter(pixels)
  ctx.putImageData(pixels, 0, 0)
  return ctx.canvas
}
