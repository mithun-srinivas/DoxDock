import { integer, luminance, surface } from '../../lib/raster.js'
import { decode } from '../../lib/imageCanvas.js'
export function ascii(data, width, invert) {
  const ramp = '@%#*+=-:. '
  let text = ''
  for (let i = 0; i < data.length; i += 4) {
    if (i && i % (4 * width) === 0) text += '\n'
    const level = luminance(data, i) / 255
    text += ramp[Math.round((invert ? 1 - level : level) * (ramp.length - 1))]
  }
  return text
}
export async function convert(file, width, invert) {
  integer(width, 10, 300, 'Columns')
  const image = await decode(file)
  try {
    const height = Math.max(1, Math.round(((width * image.height) / image.width) * 0.5))
    if (width * height > 1000000) throw new Error('Choose fewer columns or a shorter image.')
    const ctx = surface(width, height, 'white')
    ctx.drawImage(image, 0, 0, width, height)
    return ascii(ctx.getImageData(0, 0, width, height).data, width, invert)
  } finally {
    image.close?.()
  }
}
