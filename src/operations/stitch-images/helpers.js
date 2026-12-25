import { integer, surface } from '../../lib/raster.js'
export function strip(images, vertical, gap) {
  if (!images.length) throw new Error('Add at least one image.')
  integer(gap, 0, 1000, 'Gap')
  let length = 0,
    span = 0
  const offsets = images.map(({ width, height }, i) => {
    if (i) length += gap
    const offset = length
    length += vertical ? height : width
    span = Math.max(span, vertical ? width : height)
    return offset
  })
  return { width: vertical ? span : length, height: vertical ? length : span, offsets }
}
export function render(images, { direction, gap, color }) {
  const vertical = direction === 'vertical'
  const { width, height, offsets } = strip(images, vertical, gap)
  const ctx = surface(width, height, color)
  images.forEach((image, i) =>
    ctx.drawImage(
      image,
      vertical ? Math.floor((width - image.width) / 2) : offsets[i],
      vertical ? offsets[i] : Math.floor((height - image.height) / 2),
    ),
  )
  return ctx.canvas
}
