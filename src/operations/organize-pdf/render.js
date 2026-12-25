import { canvasToBlob } from '../../lib/imageCanvas.js'

export async function withPdf(file, process) {
  const { loadPdf } = await import('../../lib/pdfjs.js')
  const pdf = await loadPdf(new Uint8Array(await file.arrayBuffer()))
  try {
    if (!pdf.numPages) throw new Error('This PDF has no pages.')
    return await process(pdf)
  } finally {
    await pdf.loadingTask.destroy()
  }
}

export async function renderPage(pdf, index, rotation, maxSide, read) {
  const page = await pdf.getPage(index + 1)
  const canvas = document.createElement('canvas')
  try {
    const angle = (page.rotate + rotation) % 360
    const { width, height } = page.getViewport({ scale: 1, rotation: angle })
    const scale = maxSide / Math.max(width, height)
    const viewport = page.getViewport({ scale, rotation: angle })
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    await page.render({ canvasContext: ctx, viewport, background: '#fff' }).promise
    return await read(ctx, width, height)
  } finally {
    canvas.width = 0
    page.cleanup()
  }
}

export async function renderThumbnails(file, onProgress) {
  const thumbs = []
  try {
    return await withPdf(file, async (pdf) => {
      for (let index = 0; index < pdf.numPages; index++) {
        onProgress?.(index / pdf.numPages, `Rendering thumbnail ${index + 1} of ${pdf.numPages}…`)
        await renderPage(pdf, index, 0, 336, async ({ canvas }) => {
          const blob = await canvasToBlob(canvas, 'jpeg', 0.7)
          thumbs.push({ index, url: URL.createObjectURL(blob), w: canvas.width, h: canvas.height })
        })
      }
      return thumbs
    })
  } catch (error) {
    thumbs.forEach((t) => URL.revokeObjectURL(t.url))
    throw error
  }
}
