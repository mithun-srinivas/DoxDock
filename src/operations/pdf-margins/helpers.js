import { PDFDocument, rgb } from 'pdf-lib'

export const MM_TO_PT = 72 / 25.4
export const IN_TO_PT = 72

/**
 * Convert a non-negative measurement in mm or in to PDF points.
 * @param {number|string} value
 * @param {'mm'|'in'} [unit='mm']
 * @returns {number}
 */
export function toPoints(value, unit = 'mm') {
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0) {
    throw new Error('Margin values must be non-negative numbers.')
  }
  if (unit === 'in') return num * IN_TO_PT
  if (unit === 'mm') return num * MM_TO_PT
  throw new Error(`Unsupported unit: ${unit}`)
}

/**
 * Resolve uniform or per-side margin options into { top, right, bottom, left } in PDF points.
 * @param {{mode?:'uniform'|'per-side', unit?:'mm'|'in', uniform?:number, top?:number, right?:number, bottom?:number, left?:number}} opts
 */
export function resolveMargins(opts = {}) {
  const { mode = 'uniform', unit = 'mm', uniform = 0, top = 0, right = 0, bottom = 0, left = 0 } = opts
  if (mode === 'per-side') {
    return {
      top: toPoints(top, unit),
      right: toPoints(right, unit),
      bottom: toPoints(bottom, unit),
      left: toPoints(left, unit),
    }
  }
  const u = toPoints(uniform, unit)
  return { top: u, right: u, bottom: u, left: u }
}

/**
 * Add white margins around every page of a PDF by embedding each page onto a larger white page.
 * Preserves vector content and selectable text.
 *
 * @param {File|{arrayBuffer:()=>Promise<ArrayBuffer>}} file
 * @param {{mode?:'uniform'|'per-side', unit?:'mm'|'in', uniform?:number, top?:number, right?:number, bottom?:number, left?:number}} opts
 * @param {(value:number, message:string)=>void} [onProgress]
 * @returns {Promise<Blob>}
 */
export async function addPdfMargins(file, opts = {}, onProgress) {
  const margins = resolveMargins(opts)
  onProgress?.(0.05, 'Opening PDF…')

  let src
  try {
    src = await PDFDocument.load(await file.arrayBuffer())
  } catch {
    throw new Error('Could not read this PDF. Encrypted PDFs are not supported.')
  }

  const pages = src.getPages()
  if (!pages.length) {
    throw new Error('This PDF has no pages.')
  }

  const out = await PDFDocument.create()
  out.setProducer('DoxDock')
  out.setCreator('DoxDock — pdf-margins')

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(0.1 + (i / pages.length) * 0.8, `Adding margins to page ${i + 1} of ${pages.length}…`)
    const srcPage = pages[i]
    const { width, height } = srcPage.getSize()
    const newWidth = width + margins.left + margins.right
    const newHeight = height + margins.top + margins.bottom

    const newPage = out.addPage([newWidth, newHeight])

    newPage.drawRectangle({
      x: 0,
      y: 0,
      width: newWidth,
      height: newHeight,
      color: rgb(1, 1, 1),
    })

    if (srcPage.node.Contents()) {
      const [embedded] = await out.embedPages([srcPage])
      newPage.drawPage(embedded, {
        x: margins.left,
        y: margins.bottom,
        width,
        height,
      })
    }
  }

  onProgress?.(0.95, 'Saving PDF…')
  const bytes = await out.save()
  onProgress?.(1, 'Done')
  return new Blob([bytes], { type: 'application/pdf' })
}
