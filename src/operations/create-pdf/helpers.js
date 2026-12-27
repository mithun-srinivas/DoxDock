import { htmlToBlocks } from '../../lib/htmlBlocks.js'
import { renderBlocksToPdf } from '../../lib/pdfLayout.js'

const MAX_HTML_SIZE = 12 * 1024 * 1024
const MAX_IMAGE_SIZE = 5 * 1024 * 1024

const ALLOWED_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'UL',
  'OL',
  'LI',
  'BR',
  'BLOCKQUOTE',
  'PRE',
  'CODE',
  'HR',
  'IMG',
])

const REMOVE_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'SVG',
  'MATH',
  'FORM',
  'INPUT',
  'LINK',
  'META',
  'BASE',
])

function isAllowedImage(src) {
  if (typeof src !== 'string') return false

  if (src.length > MAX_IMAGE_SIZE * 1.4) return false

  return /^data:image\/(png|jpeg);base64,[a-z0-9+/]+=*$/i.test(src)
}

export function sanitizeEditorHtml(html) {
  const doc = new DOMParser().parseFromString(
    String(html),
    'text/html',
  )

  const cleanNode = (parent) => {
    for (const node of [...parent.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE) {
        continue
      }

      if (node.nodeType !== Node.ELEMENT_NODE) {
        node.remove()
        continue
      }

      const tag = node.tagName

      if (REMOVE_TAGS.has(tag)) {
        node.remove()
        continue
      }

      if (!ALLOWED_TAGS.has(tag)) {
        cleanNode(node)
        node.replaceWith(...node.childNodes)
        continue
      }

      if (tag === 'IMG') {
        const src = node.getAttribute('src')

        if (!isAllowedImage(src)) {
          node.remove()
          continue
        }

        const alt = (node.getAttribute('alt') || '').slice(0, 300)

        for (const attr of [...node.attributes]) {
          node.removeAttribute(attr.name)
        }

        node.setAttribute('src', src)
        node.setAttribute('alt', alt)

        continue
      }

      for (const attr of [...node.attributes]) {
        node.removeAttribute(attr.name)
      }

      cleanNode(node)
    }
  }

  cleanNode(doc.body)

  return doc.body.innerHTML
}

export async function createPdf(html, options = {}, onProgress) {
  const source = String(html || '')

  if (!source.trim()) {
    throw new Error('Please write some content before creating the PDF.')
  }

  if (source.length > MAX_HTML_SIZE) {
    throw new Error('The document is too large. Please reduce its content.')
  }

  onProgress?.(0.2, 'Securing document content...')

  const safeHtml = sanitizeEditorHtml(source)

  const safeDocument = new DOMParser().parseFromString(
    safeHtml,
    'text/html',
  )

  const hasText = safeDocument.body.textContent.trim()
  const hasImage = safeDocument.body.querySelector('img') !== null

  if (!hasText && !hasImage) {
    throw new Error('The document does not contain any readable content.')
  }

  onProgress?.(0.45, 'Parsing document...')

  const blocks = htmlToBlocks(safeHtml)

  onProgress?.(0.65, 'Rendering PDF...')

  const blob = await renderBlocksToPdf(blocks, {
    pageSize: options.pageSize || 'A4',
    fontSize: Number(options.fontSize) || 11,
  })

  onProgress?.(1, 'Done')

  return blob
}