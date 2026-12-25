import { surface } from '../../lib/raster.js'
export const presets = {
  'Instagram post': [1080, 1080],
  'Instagram portrait': [1080, 1350],
  'Instagram story': [1080, 1920],
  'X header': [1500, 500],
  'LinkedIn banner': [1584, 396],
  'YouTube thumbnail': [1280, 720],
  'YouTube banner': [2560, 1440],
  'Facebook cover': [820, 312],
  'Pinterest pin': [1000, 1500],
}
export function placement({ width, height }, [w, h], mode) {
  const scale = (mode === 'fill' ? Math.max : Math.min)(w / width, h / height)
  return [(w - width * scale) / 2, (h - height * scale) / 2, width * scale, height * scale]
}
export function render(image, { preset, mode, color }) {
  const dims = presets[preset]
  const ctx = surface(...dims, color)
  ctx.drawImage(image, ...placement(image, dims, mode))
  return ctx.canvas
}
