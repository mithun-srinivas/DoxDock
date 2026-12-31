import { PDFDocument } from 'pdf-lib'
import { loadPdf } from '../../lib/pdfjs.js'
import { findPII } from './helpers.js'

const SCALE = 2

const openPdf = async (data) => loadPdf(new Uint8Array(await data.arrayBuffer()))

// Join the text runs of a page, remembering where each run sits in the string
function joinItems(items) {
  let text = ''
  let last = null
  const runs = []
  for (const item of items) {
    if (!item.str) continue
    if (last) {
      const [, , , , x, y] = item.transform
      const sameLine = Math.abs(y - last.transform[5]) <= 2
      const gap = x - (last.transform[4] + last.width)
      if (!sameLine) text += '\n'
      else if (gap > 1 && !text.endsWith(' ')) text += ' '
    }
    runs.push({ item, start: text.length })
    text += item.str
    last = item
  }
  return { text, runs }
}

export async function scanPdf(file) {
  const pdf = await openPdf(file)
  const matches = []
  let emptyPages = 0
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const { items } = await page.getTextContent()
      const { text, runs } = joinItems(items)
      if (!text.trim()) emptyPages++
      for (const match of findPII(text)) {
        const parts = runs
          .filter((r) => r.start < match.end && r.start + r.item.str.length > match.start)
          .map((r) => ({
            item: r.item,
            from: Math.max(0, match.start - r.start),
            to: Math.min(r.item.str.length, match.end - r.start),
          }))
        matches.push({ ...match, page: n, parts })
      }
    }
  } finally {
    await pdf.cleanup()
  }
  return { matches, emptyPages }
}

function mask(ctx, viewport, { item, from, to }) {
  const [a, b, c, d, x, y] = item.transform
  const along = Math.hypot(a, b)
  const size = Math.hypot(c, d)
  ctx.font = '100px sans-serif'
  const total = ctx.measureText(item.str).width
  const offset = (i) => (ctx.measureText(item.str.slice(0, i)).width / total) * item.width
  const left = offset(from) - size * 0.3
  const right = offset(to) + size * 0.3
  const corners = [
    [left, -0.35],
    [right, -0.35],
    [right, 1.1],
    [left, 1.1],
  ].map(([w, h]) => viewport.convertToViewportPoint(x + (a / along) * w + c * h, y + (b / along) * w + d * h))
  ctx.beginPath()
  corners.forEach(([px, py]) => ctx.lineTo(px, py))
  ctx.fill()
}

export async function redactPdf(file, matches) {
  const pdf = await openPdf(file)
  const output = await PDFDocument.create()
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const viewport = page.getViewport({ scale: SCALE })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const ctx = canvas.getContext('2d')
      await page.render({ canvas, canvasContext: ctx, viewport }).promise
      ctx.fillStyle = '#000'
      for (const match of matches.filter((m) => m.page === n)) {
        for (const part of match.parts) mask(ctx, viewport, part)
      }
      const png = await output.embedPng(canvas.toDataURL('image/png'))
      const size = [viewport.width / SCALE, viewport.height / SCALE]
      output.addPage(size).drawImage(png, { x: 0, y: 0, width: size[0], height: size[1] })
    }
  } finally {
    await pdf.cleanup()
  }
  const blob = new Blob([await output.save()], { type: 'application/pdf' })

  // Fail closed: the saved file must contain no extractable text
  const check = await scanText(blob)
  if (check.trim()) throw new Error('Verification failed: text is still recoverable.')
  return blob
}

async function scanText(blob) {
  const pdf = await openPdf(blob)
  let text = ''
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const { items } = await page.getTextContent()
      text += items.map((i) => i.str || '').join('')
    }
  } finally {
    await pdf.cleanup()
  }
  return text
}
