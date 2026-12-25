import { integer, surface } from '../../lib/raster.js'
export function frameSize({ width, height }, { border, padding }) {
  const inset = integer(border, 0, 2000, 'Border') + integer(padding, 0, 2000, 'Padding')
  return { width: width + 2 * inset, height: height + 2 * inset, inset }
}
export function render(image, options) {
  const { width, height, inset } = frameSize(image, options)
  const ctx = surface(width, height, options.color)
  const b = options.border
  ctx.clearRect(b, b, width - 2 * b, height - 2 * b)
  if (options.padding) {
    ctx.fillStyle = options.inner
    ctx.fillRect(b, b, width - 2 * b, height - 2 * b)
  }
  ctx.drawImage(image, inset, inset)
  return ctx.canvas
}
