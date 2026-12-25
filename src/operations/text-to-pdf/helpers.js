import { PDFDocument, StandardFonts, PageSizes } from 'pdf-lib'
import { surface, integer } from '../../lib/raster.js'
import { canvasToBlob } from '../../lib/imageCanvas.js'

export function wrapLine(line, available, measure) {
  const lines = []
  let current = ''
  for (const token of line.match(/\s+|\S+/gu) ?? []) {
    if (current && measure(current) + measure(token) > available) {
      lines.push(current)
      current = ''
    }
    if (measure(token) <= available) {
      current += token
      continue
    }
    let width = 0
    for (const char of token) {
      const size = measure(char)
      if (width + size > available && current) {
        lines.push(current)
        current = ''
        width = 0
      }
      current += char
      width += size
    }
  }
  lines.push(current)
  return lines
}

export async function textPdf(text, { paper, margin, size, family }, progress) {
  if (!text.trim()) throw new Error('Paste text or choose a .txt file.')
  integer(size, 6, 72, 'Font size')
  integer(margin, 0, 90, 'Margin')
  const [width, height] = PageSizes[paper]
  const inset = (margin * 72) / 25.4
  const available = width - 2 * inset
  const leading = size * 1.35
  if (available < size || height - 2 * inset < leading) throw new Error('Choose a smaller margin or font.')
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(family === 'serif' ? StandardFonts.TimesRoman : StandardFonts.Courier)
  const supported = new Set(font.getCharacterSet())
  let page = pdf.addPage([width, height])
  let y = height - inset
  const lines = text.replace(/\t/g, '    ').split(/\r\n?|\n/)
  let ctx
  for (const [i, line] of lines.entries()) {
    if (i % 100 === 0) progress?.(i / lines.length, 'Formatting text…')
    // Standard PDF fonts have limited coverage. Draw unsupported lines with
    // the local system font instead of silently losing Unicode characters.
    const raster = Array.from(line).some((c) => !supported.has(c.codePointAt(0)))
    if (raster && !ctx) {
      ctx = surface(Math.ceil(available * 2), Math.ceil(leading * 2))
      ctx.font = size * 2 + 'px ' + family
    }
    const measure = raster ? (s) => ctx.measureText(s).width / 2 : (s) => font.widthOfTextAtSize(s, size)
    for (const row of wrapLine(line, available, measure)) {
      if (y - leading < inset) {
        page = pdf.addPage([width, height])
        y = height - inset
      }
      if (row && raster) {
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
        ctx.fillText(row, 0, size * 2)
        const image = await pdf.embedPng(await (await canvasToBlob(ctx.canvas, 'png')).arrayBuffer())
        page.drawImage(image, { x: inset, y: y - leading, width: available, height: leading })
      } else if (row) page.drawText(row, { x: inset, y: y - size, font, size })
      y -= leading
    }
  }
  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
