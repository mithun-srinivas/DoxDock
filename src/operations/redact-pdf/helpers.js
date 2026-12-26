import { PDFDocument, rgb } from 'pdf-lib'
import { loadPdf } from '../../lib/pdfjs.js'

// Resolution used when rasterizing a redacted page.
const REDACT_DPI = 150
const SCALE = REDACT_DPI / 72

/**
 * Rasterize one pdf.js page to a canvas and burn in the redaction boxes.
 *
 * @param {import('pdfjs-dist').PDFPageProxy} page
 * @param {Array<{x:number,y:number,w:number,h:number}>} boxes
 *   Boxes in pdf-point coordinates (origin bottom-left, as pdf-lib uses).
 * @returns {Promise<Blob>} JPEG blob
 */
async function rasterizePage(page, boxes) {
  const viewport = page.getViewport({ scale: SCALE })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  const ctx = canvas.getContext('2d')

  // White background so transparent PDFs don't produce artifacts.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  await page.render({ canvasContext: ctx, viewport }).promise

  // Burn in redaction boxes. PDF coordinates are bottom-left origin; canvas is
  // top-left. We convert here using the page's un-scaled point height.
  const ptHeight = page.getViewport({ scale: 1 }).height
  ctx.fillStyle = '#000000'
  for (const b of boxes) {
    // b.{x,y,w,h} are in pdf-point space (bottom-left origin).
    const cx = b.x * SCALE
    const cy = (ptHeight - b.y - b.h) * SCALE
    const cw = b.w * SCALE
    const ch = b.h * SCALE
    ctx.fillRect(Math.floor(cx), Math.floor(cy), Math.ceil(cw), Math.ceil(ch))
  }

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
}

/**
 * Redact a PDF.
 *
 * @param {File} file  Source PDF
 * @param {Map<number, Array<{x:number,y:number,w:number,h:number}>>} boxesByPage
 *   1-indexed page number -> array of boxes in pdf-point coordinates.
 * @param {(value:number, message:string)=>void} onProgress
 * @returns {Promise<{blob:Blob, filename:string, pageCount:number, redactedPages:number}>}
 */
export async function redactPdf(file, boxesByPage, onProgress) {
  const bytes = new Uint8Array(await file.arrayBuffer())

  // Load with pdf.js for rendering and pdf-lib for assembling the output.
  const [pdfJs, pdfLib] = await Promise.all([
    loadPdf(bytes),
    PDFDocument.load(bytes),
  ])

  const total = pdfJs.numPages
  const out = await PDFDocument.create()

  for (let i = 1; i <= total; i++) {
    onProgress((i - 1) / total, `Processing page ${i} of ${total}\u2026`)

    const boxes = boxesByPage.get(i)
    if (!boxes || boxes.length === 0) {
      // No redactions on this page — copy it verbatim to keep text selectable.
      const [copied] = await out.copyPages(pdfLib, [i - 1])
      out.addPage(copied)
    } else {
      // Rasterize and burn in black boxes.
      const jsPage = await pdfJs.getPage(i)
      const jpeg = await rasterizePage(jsPage, boxes)
      jsPage.cleanup?.()

      const jpegBytes = new Uint8Array(await jpeg.arrayBuffer())
      const img = await out.embedJpg(jpegBytes)

      // Preserve original page dimensions (in points).
      const ptViewport = jsPage.getViewport({ scale: 1 })
      const page = out.addPage([ptViewport.width, ptViewport.height])
      page.drawImage(img, { x: 0, y: 0, width: ptViewport.width, height: ptViewport.height })
    }
  }

  onProgress(0.97, 'Saving\u2026')
  const outBytes = await out.save()
  const blob = new Blob([outBytes], { type: 'application/pdf' })

  return {
    blob,
    filename: `${baseName(file.name)}-redacted.pdf`,
    pageCount: total,
    redactedPages: boxesByPage.size,
  }
}

/** Strip the extension and return the base filename. */
function baseName(name) {
  return name.replace(/\.[^.]+$/, '')
}
