import { surface, integer } from '../../lib/raster.js'
export function labelColor(color) {
  const [r, g, b] = color
    .slice(1)
    .match(/../g)
    .map((n) => parseInt(n, 16))
  return r * 299 + g * 587 + b * 114 > 140000 ? '#111827' : '#ffffff'
}
export function render(_image, { width, height, color, label }) {
  integer(width, 1, 16384, 'Width')
  integer(height, 1, 16384, 'Height')
  const ctx = surface(width, height, color)
  if (label) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = labelColor(color)
    ctx.font = '600 ' + Math.max(1, Math.min(height / 4, width / 10)) + 'px sans-serif'
    ctx.fillText(width + ' × ' + height, width / 2, height / 2, width * 0.9)
  }
  return ctx.canvas
}
