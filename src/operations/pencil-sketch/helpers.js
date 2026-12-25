import { luminance, filterPixels } from '../../lib/raster.js'
export function outline({ data, width, height }, strength) {
  const gray = new Uint8ClampedArray(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = luminance(data, i * 4)
  for (let y = 0; y < height; y++) {
    const top = Math.max(y - 1, 0) * width,
      mid = y * width,
      bottom = Math.min(y + 1, height - 1) * width
    for (let x = 0; x < width; x++) {
      const l = Math.max(x - 1, 0),
        r = Math.min(x + 1, width - 1)
      const dx =
        gray[top + r] -
        gray[top + l] +
        2 * (gray[mid + r] - gray[mid + l]) +
        gray[bottom + r] -
        gray[bottom + l]
      const dy =
        gray[bottom + l] -
        gray[top + l] +
        2 * (gray[bottom + x] - gray[top + x]) +
        gray[bottom + r] -
        gray[top + r]
      const i = (mid + x) * 4
      data[i] = data[i + 1] = data[i + 2] = 255 - (Math.hypot(dx, dy) * strength) / 100
    }
  }
}
export function render(image, { strength }) {
  return filterPixels(image, (pixels) => outline(pixels, strength))
}
