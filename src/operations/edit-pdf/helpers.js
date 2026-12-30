import { degrees, PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { loadPdf } from '../../lib/pdfjs.js'

// Font family -> pdf-lib StandardFonts, by [regular, bold, italic, boldItalic].
export const FONT_FAMILIES = {
  Helvetica: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  Times: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  Courier: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
}
// CSS font stacks for the on-screen editor.
export const FONT_CSS = {
  Helvetica: 'Helvetica, Arial, sans-serif',
  Times: '"Times New Roman", Times, serif',
  Courier: '"Courier New", Courier, monospace',
}
function standardFontFor(a) {
  const fam = FONT_FAMILIES[a.fontFamily] || FONT_FAMILIES.Helvetica
  const idx = a.bold && a.italic ? 3 : a.bold ? 1 : a.italic ? 2 : 0
  return fam[idx]
}

function normalizeRotation(rotation) {
  return ((rotation % 360) + 360) % 360
}

export function editorPointToPdf(point, cropBox, rotation) {
  const { x, y, width, height } = cropBox
  const right = x + width
  const top = y + height
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: x + point.y, y: y + point.x }
    case 180:
      return { x: right - point.x, y: y + point.y }
    case 270:
      return { x: right - point.y, y: top - point.x }
    default:
      return { x: x + point.x, y: top - point.y }
  }
}

export function editorBoxToPdf(a, cropBox, rotation) {
  const corners = [
    { x: a.x, y: a.y },
    { x: a.x + a.w, y: a.y },
    { x: a.x, y: a.y + a.h },
    { x: a.x + a.w, y: a.y + a.h },
  ].map((point) => editorPointToPdf(point, cropBox, rotation))
  const xs = corners.map((point) => point.x)
  const ys = corners.map((point) => point.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return rgb(0, 0, 0)
  const n = parseInt(m[1], 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/** Load a pdf.js document from bytes (uses a copy so the original stays intact for export). */
export function openForRender(bytes) {
  return loadPdf(bytes.slice(0))
}

/**
 * Render one page into a canvas at a CSS width. Returns page point-size + the
 * px-per-point scale used, so annotation coordinates (stored in points) map to
 * on-screen pixels.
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
  // Cancel any in-flight render on this canvas (StrictMode double-invoke safety).
  if (canvas.__task) {
    try {
      canvas.__task.cancel()
    } catch {
      /* ignore */
    }
  }
  const task = page.render({ canvasContext: ctx, viewport })
  canvas.__task = task
  // The pixel render happens in the background; we do NOT await it. The page
  // dimensions are already known, so we return them immediately — this keeps the
  // returned value independent of whether the render is later cancelled (which is
  // what StrictMode's double-invoke does), so the editor always gets its size.
  task.promise
    .catch(() => {})
    .finally(() => {
      if (canvas.__task === task) canvas.__task = null
    })
  return { widthPt, heightPt, scale }
}

/** Prepare an image file for placement: keep JPEG/PNG as-is, transcode others to PNG. */
export async function prepareImage(file) {
  const type = (file.type || '').toLowerCase()
  let bytes = new Uint8Array(await file.arrayBuffer())
  let mime = type
  if (type !== 'image/png' && type !== 'image/jpeg' && type !== 'image/jpg') {
    const bmp = await createImageBitmap(new Blob([bytes], { type: type || 'image/*' }))
    const c = document.createElement('canvas')
    c.width = bmp.width
    c.height = bmp.height
    c.getContext('2d').drawImage(bmp, 0, 0)
    bmp.close?.()
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
    bytes = new Uint8Array(await blob.arrayBuffer())
    mime = 'image/png'
  }
  const url = URL.createObjectURL(new Blob([bytes.slice(0)], { type: mime }))
  const dims = await new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => rej(new Error('Could not read that image.'))
    img.src = url
  })
  return { bytes, mime, url, naturalW: dims.w, naturalH: dims.h }
}

/**
 * Bake all annotations into the original PDF and return a Blob.
 * Annotation coordinates are viewport points with a top-left origin.
 */
export async function exportEditedPdf(origBytes, annotations, onProgress) {
  onProgress?.(0.2, 'Opening PDF…')
  const doc = await PDFDocument.load(origBytes)
  const pages = doc.getPages()
  const imgCache = new Map()
  const fontCache = new Map()
  const getFont = async (name) => {
    if (!fontCache.has(name)) fontCache.set(name, await doc.embedFont(name))
    return fontCache.get(name)
  }

  const list = [...annotations].sort((a, b) => a.page - b.page)
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    const page = pages[a.page]
    if (!page) continue
    onProgress?.(0.3 + (0.6 * i) / list.length, 'Applying edits…')
    const cropBox = page.getCropBox()
    const rotation = normalizeRotation(page.getRotation().angle)

    if (a.type === 'text') {
      const size = a.fontSize
      const color = hexToRgb(a.color)
      const font = await getFont(standardFontFor(a))
      const lines = String(a.text || '').split('\n')
      lines.forEach((line, li) => {
        const baseline = editorPointToPdf({ x: a.x, y: a.y + size + li * size * 1.25 }, cropBox, rotation)
        page.drawText(line, {
          x: baseline.x,
          y: baseline.y,
          size,
          font,
          color,
          rotate: degrees(rotation),
        })
      })
    } else if (a.type === 'draw') {
      if (a.points.length < 2) continue
      const d = a.points
        .map((point, idx) => {
          const pdfPoint = editorPointToPdf(point, cropBox, rotation)
          return `${idx ? 'L' : 'M'} ${pdfPoint.x} ${-pdfPoint.y}`
        })
        .join(' ')
      page.drawSvgPath(d, {
        x: 0,
        y: 0,
        borderColor: hexToRgb(a.color),
        borderWidth: a.width,
      })
    } else if (a.type === 'highlight') {
      const box = editorBoxToPdf(a, cropBox, rotation)
      page.drawRectangle({ ...box, color: hexToRgb(a.color), opacity: 0.35 })
    } else if (a.type === 'whiteout') {
      const box = editorBoxToPdf(a, cropBox, rotation)
      page.drawRectangle({ ...box, color: rgb(1, 1, 1) })
    } else if (a.type === 'rect') {
      const box = editorBoxToPdf(a, cropBox, rotation)
      page.drawRectangle({ ...box, borderColor: hexToRgb(a.color), borderWidth: a.width })
    } else if (a.type === 'ellipse') {
      const box = editorBoxToPdf(a, cropBox, rotation)
      page.drawEllipse({ x: box.x + box.width / 2, y: box.y + box.height / 2, xScale: box.width / 2, yScale: box.height / 2, borderColor: hexToRgb(a.color), borderWidth: a.width })
    } else if (a.type === 'line') {
      page.drawLine({
        start: editorPointToPdf({ x: a.x1, y: a.y1 }, cropBox, rotation),
        end: editorPointToPdf({ x: a.x2, y: a.y2 }, cropBox, rotation),
        thickness: a.width,
        color: hexToRgb(a.color),
      })
    } else if (a.type === 'image') {
      let img = imgCache.get(a.id)
      if (!img) {
        img = a.mime === 'image/png' ? await doc.embedPng(a.bytes) : await doc.embedJpg(a.bytes)
        imgCache.set(a.id, img)
      }
      const box = editorBoxToPdf(a, cropBox, rotation)
      const origin = {
        0: { x: box.x, y: box.y },
        90: { x: box.x + box.width, y: box.y },
        180: { x: box.x + box.width, y: box.y + box.height },
        270: { x: box.x, y: box.y },
      }[rotation]
      const swapsDimensions = rotation === 90 || rotation === 270
      page.drawImage(img, {
        ...origin,
        width: swapsDimensions ? box.height : box.width,
        height: swapsDimensions ? box.width : box.height,
        rotate: degrees(rotation),
      })
    }
  }

  onProgress?.(0.95, 'Saving…')
  const out = await doc.save()
  onProgress?.(1, 'Done')
  return new Blob([out], { type: 'application/pdf' })
}
