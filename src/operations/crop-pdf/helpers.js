import { PDFDocument } from 'pdf-lib'
import { loadPdf } from '../../lib/pdfjs.js'
import { toPdfUserRect } from '../make-pdf-fillable/helpers.js'

/**
 * Load a PDF for rendering with pdf.js.
 */
export function openForCrop(bytes) {
  return loadPdf(bytes.slice(0))
}

/**
 * Render a single page to a canvas. Returns page dimensions and scale info.
 */
export async function renderPage(pdfjsDoc, pageNumber, canvas, cssWidth) {
  const page = await pdfjsDoc.getPage(pageNumber)
  const base = page.getViewport({ scale: 1 })
  const widthPt = base.width
  const heightPt = base.height
  const scale = cssWidth / widthPt
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const viewport = page.getViewport({ scale: scale * dpr })
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${heightPt * scale}px`
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  if (canvas.__task) {
    try { canvas.__task.cancel() } catch { /* ignore */ }
  }
  const task = page.render({ canvasContext: ctx, viewport })
  canvas.__task = task
  task.promise.catch(() => {}).finally(() => {
    if (canvas.__task === task) canvas.__task = null
  })
  return { widthPt, heightPt, scale: scale * dpr }
}

/**
 * Apply a crop box to PDF pages.
 *
 * @param {File} file
 * @param {{x:number, y:number, w:number, h:number, pageWidth:number, pageHeight:number,
 *          pageIndex:number, applyAll:boolean}} cropInfo
 * @param {(v:number,m:string)=>void} onProgress
 * @returns {Promise<Blob>}
 */
export async function cropPdf(file, cropInfo, onProgress) {
  const { x, y, w, h, pageWidth, pageHeight, pageIndex, applyAll } = cropInfo

  onProgress?.(0.1, 'Loading PDF…')
  const bytes = await file.arrayBuffer()
  const doc = await PDFDocument.load(bytes)
  const pages = doc.getPages()

  // The rectangle in PDF points, measured from the top-left corner of the page as shown.
  const scaleX = pageWidth / (cropInfo.canvasWidth || pageWidth)
  const scaleY = pageHeight / (cropInfo.canvasHeight || pageHeight)
  const clamp = (value, max) => Math.max(0, Math.min(value, max))
  const left = clamp(x * scaleX, pageWidth)
  const top = clamp(y * scaleY, pageHeight)
  const width = clamp((x + w) * scaleX, pageWidth) - left
  const height = clamp((y + h) * scaleY, pageHeight) - top

  if (width < 10 || height < 10) {
    throw new Error('The crop area is too small. Draw a larger rectangle.')
  }

  const targetPages = applyAll ? pages : [pages[pageIndex]]

  for (let i = 0; i < targetPages.length; i++) {
    onProgress?.(0.3 + (0.6 * i) / targetPages.length, `Cropping page ${i + 1}…`)
    const page = targetPages[i]
    // Pages can be rotated, and their visible area need not start at (0, 0).
    const box = toPdfUserRect({ x: left, y: top, width, height }, page.getCropBox(), page.getRotation().angle)
    page.setCropBox(box.x, box.y, box.width, box.height)
  }

  onProgress?.(0.95, 'Saving…')
  const out = await doc.save()
  onProgress?.(1, 'Done')
  return new Blob([out], { type: 'application/pdf' })
}
