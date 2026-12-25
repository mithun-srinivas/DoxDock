import { surface, integer } from '../../lib/raster.js'
export function crop({ width, height }, { shape, radius }) {
  const side = Math.min(width, height)
  if (shape === 'circle') return { width: side, height: side, radius: side / 2 }
  return { width, height, radius: Math.min(side / 2, integer(radius, 0, 16000, 'Radius')) }
}
export function render(image, options) {
  const { width, height, radius } = crop(image, options)
  const ctx = surface(width, height)
  ctx.beginPath()
  if (options.shape === 'circle') ctx.arc(radius, radius, radius, 0, Math.PI * 2)
  else ctx.roundRect(0, 0, width, height, radius)
  ctx.clip()
  ctx.drawImage(image, (width - image.width) / 2, (height - image.height) / 2)
  return ctx.canvas
}
