import { decode } from '../../lib/imageCanvas.js'

const RAMP = ' .:-=+*#%@'

export function imagePixelsToAscii(data, width, height, opts = {}) {
  const invert = !!opts?.invert
  const ramp = invert ? RAMP.split('').reverse().join('') : RAMP

  let text = ''
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const luminance = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      const charIndex = Math.floor((luminance / 255) * (ramp.length - 1))
      text += ramp[Math.max(0, Math.min(ramp.length - 1, charIndex))]
    }
    text += '\n'
  }
  return text
}

export async function convertImageToAscii(file, opts, onProgress) {
  onProgress?.(0.2, 'Decoding image…')
  const bitmap = await decode(file)

  const width = Math.max(10, Math.min(300, Number(opts?.width) || 100))
  // monospace characters are ~2x taller than wide, so compress height to compensate
  const height = Math.max(1, Math.round((bitmap.height / bitmap.width) * width * 0.5))

  onProgress?.(0.5, 'Reading pixels…')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()

  const { data } = ctx.getImageData(0, 0, width, height)
  const text = imagePixelsToAscii(data, width, height, opts)

  onProgress?.(1, 'Done')
  return { text, filename: 'ascii-art.txt' }
}
