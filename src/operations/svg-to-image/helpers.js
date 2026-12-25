import { PDFDocument } from 'pdf-lib'

const DANGEROUS_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
])

const URL_ATTRS = new Set(['href', 'xlink:href', 'src', 'poster', 'action', 'formaction'])

function isUnsafeUrl(value) {
  const trimmed = String(value || '').trim().toLowerCase()
  if (!trimmed || trimmed.startsWith('#')) return false
  // Allow safe local inline data images, block javascript: and external network schemes
  if (trimmed.startsWith('data:image/png') || trimmed.startsWith('data:image/jpeg') || trimmed.startsWith('data:image/webp')) {
    return false
  }
  return (
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('http:') ||
    trimmed.startsWith('https:') ||
    trimmed.startsWith('//')
  )
}

function parseLength(value) {
  if (!value) return null
  const num = parseFloat(String(value).trim())
  return Number.isFinite(num) && num > 0 ? num : null
}

/**
 * Strip executable elements, event-handler attributes, and unsafe/remote URLs.
 */
export function sanitizeSvg(svgText) {
  const parser = new DOMParser()
  const doc = parser.parseFromString(svgText, 'image/svg+xml')
  const parserError = doc.querySelector('parsererror')
  if (parserError) {
    throw new Error('Invalid SVG file. Could not parse XML markup.')
  }

  const root = doc.documentElement
  if (!root || root.localName.toLowerCase() !== 'svg') {
    throw new Error('Selected file does not contain a valid <svg> root element.')
  }

  // Remove dangerous elements
  const allElements = Array.from(root.querySelectorAll('*'))
  for (const el of allElements) {
    if (DANGEROUS_TAGS.has(el.localName.toLowerCase())) {
      el.remove()
      continue
    }

    // Remove event handlers (on*) and unsafe/external URL attributes
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name)
      } else if (URL_ATTRS.has(name) && isUnsafeUrl(attr.value)) {
        el.removeAttribute(attr.name)
      } else if (name === 'style' && /url\s*\(\s*['"]?(https?:|\/\/|javascript:)/i.test(attr.value)) {
        el.removeAttribute(attr.name)
      }
    }
  }

  // Also sanitize attributes on the root <svg> element itself
  for (const attr of Array.from(root.attributes)) {
    const name = attr.name.toLowerCase()
    if (name.startsWith('on') || (URL_ATTRS.has(name) && isUnsafeUrl(attr.value))) {
      root.removeAttribute(attr.name)
    }
  }

  // Ensure xmlns is present so standalone blob: rendering works across browsers
  if (!root.getAttribute('xmlns')) {
    root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  }

  const { width, height } = extractDimensions(root)
  if (!root.getAttribute('width')) root.setAttribute('width', String(width))
  if (!root.getAttribute('height')) root.setAttribute('height', String(height))

  const serializer = new XMLSerializer()
  return {
    svgString: serializer.serializeToString(root),
    width,
    height,
  }
}

function extractDimensions(svgEl) {
  let width = parseLength(svgEl.getAttribute('width'))
  let height = parseLength(svgEl.getAttribute('height'))

  const viewBox = svgEl.getAttribute('viewBox')
  if (viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      const [, , vbW, vbH] = parts
      if (!width && vbW > 0) width = vbW
      if (!height && vbH > 0) height = vbH
    }
  }

  // Sensible fallback if neither width/height nor viewBox is specified
  return {
    width: Math.round(width || 512),
    height: Math.round(height || 512),
  }
}

function loadSvgImage(svgString) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const img = new Image()

    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to render the SVG image.'))
    }

    img.src = url
  })
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error(`Browser failed to encode ${mime}.`))
      },
      mime,
      quality,
    )
  })
}

function baseName(filename) {
  return String(filename || 'image').replace(/\.svgz?$/i, '')
}

/**
 * Convert an SVG File to PNG, JPEG, WebP, or PDF completely client-side.
 */
export async function convertSvg(file, options = {}, onProgress) {
  const {
    format = 'png',
    scale = 2,
    quality = 0.92,
    background = '#ffffff',
    transparent = true,
  } = options

  onProgress?.(0.15, 'Sanitizing SVG…')
  const rawText = await file.text()
  const { svgString, width, height } = sanitizeSvg(rawText)

  const targetWidth = Math.max(1, Math.round(width * scale))
  const targetHeight = Math.max(1, Math.round(height * scale))

  onProgress?.(0.4, 'Rendering SVG…')
  const img = await loadSvgImage(svgString)

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const ctx = canvas.getContext('2d')

  const needsBackground = format === 'jpeg' || !transparent
  if (needsBackground) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, targetWidth, targetHeight)
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight)

  const outBase = baseName(file.name)

  if (format === 'pdf') {
    onProgress?.(0.75, 'Embedding into PDF…')
    const pngBlob = await canvasToBlob(canvas, 'image/png')
    const pngBytes = await pngBlob.arrayBuffer()

    const pdfDoc = await PDFDocument.create()
    const embeddedPng = await pdfDoc.embedPng(pngBytes)
    const page = pdfDoc.addPage([width, height])
    page.drawImage(embeddedPng, { x: 0, y: 0, width, height })

    const pdfBytes = await pdfDoc.save()
    onProgress?.(1, 'Done')
    return {
      blob: new Blob([pdfBytes], { type: 'application/pdf' }),
      filename: `${outBase}.pdf`,
      isPdf: true,
    }
  }

  onProgress?.(0.8, `Encoding ${format.toUpperCase()}…`)
  const mime = `image/${format}`
  const blob = await canvasToBlob(canvas, mime, format === 'png' ? undefined : quality)
  const ext = format === 'jpeg' ? 'jpg' : format

  onProgress?.(1, 'Done')
  return {
    blob,
    filename: `${outBase}.${ext}`,
    isPdf: false,
  }
}