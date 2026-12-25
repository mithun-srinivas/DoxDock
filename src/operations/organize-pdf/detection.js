import { renderPage, withPdf } from './render.js'

// PDF.js composites onto white. Check the darkest channel so even a small
// coloured mark counts. Allow a few barely visible specks, never a dark dot.
export function analyzePixels(data, sensitivity) {
  const threshold = { low: 2, normal: 8, high: 16 }[sensitivity]
  let ink = 0
  let darkest = 0
  // Two independent rolling checksums keep the downscaled RGB signature
  // constant-sized. Exact matches avoid merging different page numbers.
  let a = 1
  let b = 5381
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      blue = data[i + 2]
    const darkness = 255 - Math.min(r, g, blue)
    darkest = Math.max(darkest, darkness)
    if (darkness > threshold) ink++
    const rgb = (r << 16) | (g << 8) | blue
    a = Math.imul(a ^ rgb, 16777619)
    b = (Math.imul(b, 33) + rgb) | 0
  }
  const blank = darkest <= threshold * 2 && ink <= (data.length / 4) * 0.00001
  return { blank, signature: `${a}:${b}` }
}

export function groupPages(pages) {
  const blanks = []
  const groups = new Map()
  pages.forEach(({ blank, signature }, pos) => {
    if (blank) blanks.push(pos)
    else {
      if (!groups.has(signature)) groups.set(signature, [])
      groups.get(signature).push(pos)
    }
  })
  const duplicates = [...groups.values()].filter((group) => group.length > 1)
  // An all-blank document still needs one page.
  const selected = blanks.length === pages.length ? blanks.slice(1) : [...blanks]
  for (const group of duplicates) selected.push(...group.slice(1))
  return { blanks, duplicates, selected }
}

export async function detectPages(file, items, sensitivity, onProgress, signal) {
  const review = await withPdf(file, async (pdf) => {
    const cache = new Map()
    const pages = []
    for (const { pageIndex, rotation } of items) {
      signal.throwIfAborted()
      const key = `${pageIndex}:${rotation}`
      onProgress(pages.length / items.length, `Checking page ${pages.length + 1} of ${items.length}…`)
      if (!cache.has(key)) {
        const result = await renderPage(pdf, pageIndex, rotation, 768, (ctx, width, height) => {
          const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
          const { blank, signature } = analyzePixels(data, sensitivity)
          return { blank, signature: `${width}:${height}:${signature}` }
        })
        cache.set(key, result)
      }
      pages.push(cache.get(key))
    }
    return groupPages(pages)
  })
  // Cancellation can also happen during the final render or PDF cleanup.
  signal.throwIfAborted()
  return review
}
