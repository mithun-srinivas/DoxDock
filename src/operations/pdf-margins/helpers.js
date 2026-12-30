import { PDFDocument, degrees, rgb } from 'pdf-lib'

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
 * Margins are chosen for the page as the reader sees it. Return them for the sides of the
 * unrotated page, in the order top, right, bottom, left.
 */
function toPageSides({ top, right, bottom, left }, rotation) {
  const shown = [top, right, bottom, left]
  return shown.map((_, side) => shown[(side + rotation / 90) % 4])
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

  // One call for all pages, so that fonts and images they share are copied only once.
  const boxes = pages.map((page) => page.getCropBox())
  const filled = pages.map((page, i) => i).filter((i) => pages[i].node.Contents())
  const embedded = new Map()
  if (filled.length) {
    const copies = await out.embedPages(
      filled.map((i) => pages[i]),
      filled.map((i) => {
        const { x, y, width, height } = boxes[i]
        return { left: x, bottom: y, right: x + width, top: y + height }
      }),
    )
    copies.forEach((copy, k) => embedded.set(filled[k], copy))
  }

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(0.1 + (i / pages.length) * 0.8, `Adding margins to page ${i + 1} of ${pages.length}…`)
    const { width, height } = boxes[i]
    const angle = pages[i].getRotation().angle
    const rotation = angle % 90 ? 0 : ((angle % 360) + 360) % 360
    const [top, right, bottom, left] = toPageSides(margins, rotation)
    const newWidth = width + left + right
    const newHeight = height + top + bottom

    const newPage = out.addPage([newWidth, newHeight])
    newPage.setRotation(degrees(rotation))

    newPage.drawRectangle({
      x: 0,
      y: 0,
      width: newWidth,
      height: newHeight,
      color: rgb(1, 1, 1),
    })

    if (embedded.has(i)) {
      newPage.drawPage(embedded.get(i), { x: left, y: bottom, width, height })
    }
  }

  onProgress?.(0.95, 'Saving PDF…')
  const bytes = await out.save()
  onProgress?.(1, 'Done')
  return new Blob([bytes], { type: 'application/pdf' })
}
