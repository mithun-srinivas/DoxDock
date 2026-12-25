import { PDFDocument } from 'pdf-lib'

export function layout(width, height, rotation, options) {
  const factor = options.unit === 'mm' ? 72 / 25.4 : 72
  const sides = ['left', 'bottom', 'right', 'top'].map((side) => {
    const value = options.separate ? options[side] : options.margin
    if (!Number.isFinite(value) || value < 0) throw new Error('Enter a non-negative margin for each side.')
    return value * factor
  })
  // Map displayed edges back to the unrotated PDF coordinate system.
  const offset = (((4 - rotation / 90) % 4) + 4) % 4
  const [left, bottom, right, top] = sides.slice(offset).concat(sides.slice(0, offset))
  const scale = Math.min((width - left - right) / width, (height - top - bottom) / height)
  if (scale <= 0) throw new Error('Margins leave no room for content. Reduce the margins.')
  return {
    x: (width * (1 - scale) + left - right) / 2,
    y: (height * (1 - scale) + bottom - top) / 2,
    width: width * scale,
    height: height * scale,
  }
}

export async function margins(file, options, progress) {
  const source = await PDFDocument.load(await file.arrayBuffer())
  const out = await PDFDocument.create()
  for (const [i, page] of source.getPages().entries()) {
    progress?.(i / source.getPageCount(), 'Adding margins to page ' + (i + 1))
    const { x, y, width, height } = page.getCropBox()
    const dest = out.addPage([width, height])
    dest.setRotation(page.getRotation())
    const bounds = layout(width, height, page.getRotation().angle, options)
    if (page.node.Contents()) {
      const embedded = await out.embedPage(page, { left: x, bottom: y, right: x + width, top: y + height })
      dest.drawPage(embedded, bounds)
    }
  }
  return new Blob([await out.save()], { type: 'application/pdf' })
}
