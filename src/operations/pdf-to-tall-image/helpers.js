import { surface, checkSize, integer } from '../../lib/raster.js'
import { canvasToBlob } from '../../lib/imageCanvas.js'

export function pageLayout(viewports, gap) {
  const sizes = viewports.map((v) => ({ width: Math.ceil(v.width), height: Math.ceil(v.height) }))
  integer(gap, 0, 1000, 'Gap')
  let width = 0,
    height = 0
  const offsets = sizes.map((size, i) => {
    if (i) height += gap
    const y = height
    height += size.height
    width = Math.max(width, size.width)
    return y
  })
  const layout = { width, height, offsets }
  checkSize(layout.width, layout.height)
  return layout
}

export async function tall(file, { scale, gap }, progress) {
  const { loadPdf } = await import('../../lib/pdfjs.js')
  const pdf = await loadPdf(new Uint8Array(await file.arrayBuffer()))
  try {
    const views = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      views.push(page.getViewport({ scale: Number(scale) }))
    }
    const { width, height, offsets } = pageLayout(views, gap)
    const ctx = surface(width, height, 'white')
    for (const [i, viewport] of views.entries()) {
      progress?.(i / views.length, 'Rendering page ' + (i + 1) + ' of ' + views.length)
      const page = await pdf.getPage(i + 1)
      const temp = surface(Math.ceil(viewport.width), Math.ceil(viewport.height))
      try {
        await page.render({ canvasContext: temp, viewport }).promise
        ctx.drawImage(temp.canvas, Math.floor((width - temp.canvas.width) / 2), offsets[i])
      } finally {
        page.cleanup()
        temp.canvas.width = 0
      }
    }
    return await canvasToBlob(ctx.canvas, 'png')
  } finally {
    await pdf.cleanup()
  }
}
