import { PDFDocument, degrees } from 'pdf-lib'

/** Render small thumbnails for every page. Returns [{index, url, w, h}]. */
export async function renderThumbnails(file, onProgress, scale = 0.4) {
  const { loadPdf } = await import('../../lib/pdfjs.js')
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await loadPdf(data)
  if (!pdf.numPages) throw new Error('This PDF has no pages.')
  const thumbs = []
  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(i / pdf.numPages, `Rendering thumbnail ${i} of ${pdf.numPages}…`)
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.7))
    thumbs.push({ index: i - 1, url: URL.createObjectURL(blob), w: canvas.width, h: canvas.height })
    page.cleanup?.()
  }
  return thumbs
}

/** Rebuild a PDF from arranged page items; repeated source indexes duplicate pages. */
export async function buildFromOrder(file, items, onProgress) {
  if (!Array.isArray(items) || !items.length) throw new Error('You deleted every page — keep at least one.')
  const src = await PDFDocument.load(await file.arrayBuffer())
  const pageCount = src.getPageCount()
  if (!pageCount) throw new Error('This PDF has no pages.')

  for (const item of items) {
    if (!Number.isInteger(item?.pageIndex) || item.pageIndex < 0 || item.pageIndex >= pageCount) {
      throw new Error('The page selection is invalid.')
    }
    const rotation = item.rotation ?? 0
    if (!Number.isInteger(rotation) || rotation % 90 !== 0) {
      throw new Error('Page rotation must be a multiple of 90 degrees.')
    }
  }

  const out = await PDFDocument.create()
  onProgress?.(0.3, 'Assembling pages…')
  const pages = await out.copyPages(
    src,
    items.map((item) => item.pageIndex),
  )
  pages.forEach((page, index) => {
    const rotation = items[index].rotation ?? 0
    if (rotation) {
      const current = page.getRotation().angle
      page.setRotation(degrees((((current + rotation) % 360) + 360) % 360))
    }
    out.addPage(page)
  })
  onProgress?.(0.8, 'Saving…')
  const bytes = await out.save()
  return new Blob([bytes], { type: 'application/pdf' })
}
