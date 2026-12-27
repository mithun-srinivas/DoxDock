import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { createWorker } from 'tesseract.js'
import { loadPdf } from '../../lib/pdfjs.js'

const WORKER_PATH = '/models/tesseract/worker.min.js'
const CORE_PATH = '/models/tesseract'
const LANG_PATH = '/models/tesseract'

export const FONT_FAMILIES = {
  Helvetica: [
    StandardFonts.Helvetica,
    StandardFonts.HelveticaBold,
    StandardFonts.HelveticaOblique,
    StandardFonts.HelveticaBoldOblique,
  ],
  Times: [
    StandardFonts.TimesRoman,
    StandardFonts.TimesRomanBold,
    StandardFonts.TimesRomanItalic,
    StandardFonts.TimesRomanBoldItalic,
  ],
  Courier: [
    StandardFonts.Courier,
    StandardFonts.CourierBold,
    StandardFonts.CourierOblique,
    StandardFonts.CourierBoldOblique,
  ],
}

export const FONT_CSS = {
  Helvetica: 'Helvetica, Arial, sans-serif',
  Times: '"Times New Roman", Times, serif',
  Courier: '"Courier New", Courier, monospace',
}

function standardFontFor(region) {
  const fam = FONT_FAMILIES[region.fontFamily] || FONT_FAMILIES.Helvetica
  const idx = region.bold && region.italic ? 3 : region.bold ? 1 : region.italic ? 2 : 0
  return fam[idx]
}

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return rgb(0, 0, 0)
  const n = parseInt(m[1], 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

function toHex(r, g, b) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

/**
 * Sample the background color around a bounding box by taking the median RGB
 * of a 2px ring just outside the box. Falls back to '#ffffff' if unavailable.
 */
export function sampleBackgroundColor(imageData, canvasW, canvasH, bbox) {
  if (!imageData?.data || !canvasW || !canvasH || !bbox) return '#ffffff'
  const data = imageData.data
  const x0 = Math.max(0, Math.floor(bbox.x0) - 2)
  const y0 = Math.max(0, Math.floor(bbox.y0) - 2)
  const x1 = Math.min(canvasW - 1, Math.ceil(bbox.x1) + 2)
  const y1 = Math.min(canvasH - 1, Math.ceil(bbox.y1) + 2)

  const rs = []
  const gs = []
  const bs = []

  const pushPixel = (px, py) => {
    const idx = (py * canvasW + px) * 4
    rs.push(data[idx])
    gs.push(data[idx + 1])
    bs.push(data[idx + 2])
  }

  const stepX = Math.max(1, Math.floor((x1 - x0) / 16))
  for (let x = x0; x <= x1; x += stepX) {
    pushPixel(x, y0)
    pushPixel(x, y1)
  }
  const stepY = Math.max(1, Math.floor((y1 - y0) / 8))
  for (let y = y0; y <= y1; y += stepY) {
    pushPixel(x0, y)
    pushPixel(x1, y)
  }

  if (!rs.length) return '#ffffff'
  rs.sort((a, b) => a - b)
  gs.sort((a, b) => a - b)
  bs.sort((a, b) => a - b)
  const mid = Math.floor(rs.length / 2)
  return toHex(rs[mid], gs[mid], bs[mid])
}

/**
 * Convert Tesseract recognize() result blocks into editable PDF-point regions.
 */
export function extractOcrRegions(data, canvasW, canvasH, widthPt, heightPt, pageIndex, imageData) {
  if (!data?.blocks?.length || !canvasW || !canvasH) return []
  const scaleX = widthPt / canvasW
  const scaleY = heightPt / canvasH
  const regions = []
  let seq = 0

  for (const block of data.blocks) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const text = String(line.text || '').replace(/\s+/g, ' ').trim()
        if (!text || !line.bbox) continue
        const { x0, y0, x1, y1 } = line.bbox
        const w = (x1 - x0) * scaleX
        const h = (y1 - y0) * scaleY
        if (w < 2 || h < 2) continue

        const fontSize = Math.max(6, Math.min(72, Math.round(h * 0.78 * 10) / 10))
        const bgColor = sampleBackgroundColor(imageData, canvasW, canvasH, line.bbox)

        regions.push({
          id: `p${pageIndex}_r${++seq}`,
          page: pageIndex,
          x: x0 * scaleX,
          y: y0 * scaleY,
          w,
          h,
          originalText: text,
          text,
          fontSize,
          fontFamily: 'Helvetica',
          color: '#000000',
          bgColor,
          bold: false,
          italic: false,
        })
      }
    }
  }

  return regions
}

export function isRegionModified(region) {
  return region.text !== region.originalText
}

/** Load a pdf.js document from bytes (uses a copy so the original stays intact for export). */
export function openForRender(bytes) {
  return loadPdf(bytes.slice(0))
}

/**
 * Render one page into a visible canvas at a CSS width.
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
    try {
      canvas.__task.cancel()
    } catch {
      /* ignore */
    }
  }
  const task = page.render({ canvasContext: ctx, viewport })
  canvas.__task = task
  task.promise
    .catch(() => {})
    .finally(() => {
      if (canvas.__task === task) canvas.__task = null
    })
  return { widthPt, heightPt, scale }
}

/**
 * Create a local Tesseract worker using bundled offline assets.
 */
export async function createOcrWorker(onProgress) {
  return createWorker('eng', undefined, {
    workerPath: WORKER_PATH,
    corePath: CORE_PATH,
    langPath: LANG_PATH,
    logger: (message) => {
      const progress = Number(message.progress)
      if (Number.isFinite(progress)) {
        onProgress?.(Math.min(progress, 0.99), message.status || 'Recognizing text…')
      }
    },
  })
}

/**
 * Render a PDF page offscreen at high enough resolution for OCR and return
 * recognized editable regions in PDF points.
 */
export async function recognizePdfPage(pdfjsDoc, pageIndex, worker, onProgress) {
  const page = await pdfjsDoc.getPage(pageIndex + 1)
  const base = page.getViewport({ scale: 1 })
  const widthPt = base.width
  const heightPt = base.height

  // Target ~1600px on the longest side (clamped to [1.5, 3]x) for crisp OCR without huge memory.
  const targetScale = Math.max(1.5, Math.min(3, 1600 / Math.max(widthPt, heightPt)))
  const viewport = page.getViewport({ scale: targetScale })

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  onProgress?.(0.1, `Rendering page ${pageIndex + 1} for OCR…`)
  await page.render({ canvasContext: ctx, viewport }).promise

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  onProgress?.(0.25, `Running OCR on page ${pageIndex + 1}…`)

  const { data } = await worker.recognize(canvas, undefined, { blocks: true })
  const regions = extractOcrRegions(
    data,
    canvas.width,
    canvas.height,
    widthPt,
    heightPt,
    pageIndex,
    imageData,
  )

  onProgress?.(1, 'OCR complete')
  return regions
}

/**
 * Apply cover-and-retype edits for modified regions only; untouched regions
 * and pages are left completely unchanged.
 */
export async function exportScannedPdf(origBytes, regions, onProgress) {
  onProgress?.(0.15, 'Opening PDF…')
  const doc = await PDFDocument.load(origBytes)
  const pages = doc.getPages()
  const modified = regions.filter(isRegionModified)

  const fontCache = new Map()
  const getFont = async (name) => {
    if (!fontCache.has(name)) fontCache.set(name, await doc.embedFont(name))
    return fontCache.get(name)
  }

  for (let i = 0; i < modified.length; i++) {
    const r = modified[i]
    const page = pages[r.page]
    if (!page) continue
    onProgress?.(0.25 + (0.65 * i) / Math.max(1, modified.length), 'Applying text edits…')

    const H = page.getHeight()
    const pad = 1.5

    // Cover original scanned pixels with background-sampled (or white) rectangle.
    page.drawRectangle({
      x: Math.max(0, r.x - pad),
      y: Math.max(0, H - (r.y + r.h) - pad),
      width: r.w + pad * 2,
      height: r.h + pad * 2,
      color: hexToRgb(r.bgColor || '#ffffff'),
    })

    const text = String(r.text || '')
    if (text.trim().length > 0) {
      const font = await getFont(standardFontFor(r))
      const color = hexToRgb(r.color)
      const size = r.fontSize
      const lines = text.split('\n')
      lines.forEach((line, li) => {
        page.drawText(line, {
          x: r.x,
          y: H - r.y - size * 0.88 - li * size * 1.25,
          size,
          font,
          color,
        })
      })
    }
  }

  onProgress?.(0.95, 'Saving PDF…')
  const out = await doc.save()
  onProgress?.(1, 'Done')
  return new Blob([out], { type: 'application/pdf' })
}
