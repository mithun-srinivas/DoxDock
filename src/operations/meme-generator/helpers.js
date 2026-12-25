import { surface } from '../../lib/raster.js'
export function wrap(text, limit, measure) {
  const lines = []
  let line = ''
  for (const word of text.trim().toUpperCase().split(/\s+/)) {
    const next = line ? line + ' ' + word : word
    if (line && measure(next) > limit) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}
export function render(image, { top, bottom, size }) {
  const { width, height } = image
  const ctx = surface(width, height)
  ctx.drawImage(image, 0, 0)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#000'
  const measure = (text) => ctx.measureText(text).width
  for (const [text, lower] of [
    [top, false],
    [bottom, true],
  ]) {
    if (!text.trim()) continue
    let font = (Math.min(width, height) * size) / 100
    let lines
    for (;;) {
      ctx.font = '900 ' + font + 'px Impact, Arial, sans-serif'
      lines = wrap(text, width * 0.93, measure)
      if (
        (lines.length * font * 1.15 <= height * 0.43 &&
          lines.every((line) => measure(line) <= width * 0.93)) ||
        font <= 1
      )
        break
      font *= 0.92
    }
    ctx.lineWidth = font * 0.09
    const start = lower ? height * 0.97 - lines.length * font * 1.15 : height * 0.03
    lines.forEach((line, i) => {
      const y = start + (i + 0.5) * font * 1.15
      ctx.strokeText(line, width / 2, y, width * 0.93)
      ctx.fillText(line, width / 2, y, width * 0.93)
    })
  }
  return ctx.canvas
}
