import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef } from 'pdf-lib'
import { baseName, parsePageRanges } from '../../lib/format.js'

async function subsetPdf(srcDoc, pageIndices) {
  const out = await PDFDocument.create()
  const pages = await out.copyPages(srcDoc, pageIndices)
  pages.forEach((p) => out.addPage(p))
  const bytes = await out.save()
  return new Blob([bytes], { type: 'application/pdf' })
}

/**
 * Group page indices by pages containing `phrase`.
 * Pages before the first match stay in the first group so no pages are dropped.
 * Returns [] if no page matches.
 *
 * @param {string[]} pageTexts
 * @param {string} phrase
 * @param {{ caseSensitive?: boolean }} [opts]
 * @returns {number[][]}
 */
export function groupPagesByText(pageTexts, phrase, { caseSensitive = false } = {}) {
  const raw = String(phrase ?? '').trim()
  if (!raw) throw new Error('Enter a phrase to split on.')
  const needle = caseSensitive ? raw : raw.toLowerCase()

  const matchIndices = []
  for (let i = 0; i < pageTexts.length; i++) {
    const haystack = caseSensitive ? String(pageTexts[i] ?? '') : String(pageTexts[i] ?? '').toLowerCase()
    if (haystack.includes(needle)) matchIndices.push(i)
  }
  if (!matchIndices.length) return []

  const groups = []
  if (matchIndices[0] > 0) {
    groups.push(Array.from({ length: matchIndices[0] }, (_, k) => k))
  }
  for (let m = 0; m < matchIndices.length; m++) {
    const start = matchIndices[m]
    const end = m + 1 < matchIndices.length ? matchIndices[m + 1] : pageTexts.length
    groups.push(Array.from({ length: end - start }, (_, k) => start + k))
  }
  return groups
}

/**
 * Compute left and right CropBoxes for slicing a page down the visual middle,
 * accounting for PDF page rotation (0, 90, 180, 270 degrees).
 *
 * @param {{ x: number, y: number, width: number, height: number }} box
 * @param {number} [rotationAngle]
 * @returns {[{ x: number, y: number, width: number, height: number }, { x: number, y: number, width: number, height: number }]}
 */
export function computeHalfCropBoxes(box, rotationAngle = 0) {
  const angle = (((Math.round(rotationAngle / 90) * 90) % 360) + 360) % 360
  if (angle === 90 || angle === 270) {
    const halfH = box.height / 2
    const low = { x: box.x, y: box.y, width: box.width, height: halfH }
    const high = { x: box.x, y: box.y + halfH, width: box.width, height: box.height - halfH }
    return angle === 90 ? [low, high] : [high, low]
  }
  const halfW = box.width / 2
  const left = { x: box.x, y: box.y, width: halfW, height: box.height }
  const right = { x: box.x + halfW, y: box.y, width: box.width - halfW, height: box.height }
  return angle === 180 ? [right, left] : [left, right]
}

async function slicePagesInHalf(src, total, onProgress) {
  const out = await PDFDocument.create()
  for (let i = 0; i < total; i++) {
    onProgress?.(i / total, `Slicing page ${i + 1} of ${total}…`)
    const srcPage = src.getPage(i)
    const box = srcPage.getCropBox()
    const rotation = srcPage.getRotation().angle
    const [firstBox, secondBox] = computeHalfCropBoxes(box, rotation)
    const [firstPage, secondPage] = await out.copyPages(src, [i, i])
    firstPage.setCropBox(firstBox.x, firstBox.y, firstBox.width, firstBox.height)
    secondPage.setCropBox(secondBox.x, secondBox.y, secondBox.width, secondBox.height)
    out.addPage(firstPage)
    out.addPage(secondPage)
  }
  const bytes = await out.save()
  return new Blob([bytes], { type: 'application/pdf' })
}

// Greedily pack pages into groups so each rendered PDF stays at/under `limitBytes`.
// A single page larger than the limit becomes its own (over-size) group — flagged, not dropped.
async function packBySize(src, total, limitBytes, onProgress) {
  const groups = []
  let current = []
  for (let i = 0; i < total; i++) {
    onProgress?.(i / total, `Packing page ${i + 1} of ${total}…`)
    const candidate = [...current, i]
    const blob = await subsetPdf(src, candidate)
    if (blob.size > limitBytes && current.length) {
      // Adding page i overflows the current group: close it and start a new one with page i.
      groups.push(current)
      current = [i]
    } else {
      current = candidate
    }
  }
  if (current.length) groups.push(current)
  return groups
}

const nameKey = (name) => name?.asBytes?.().join()

// Collect the named destinations of a PDF (LaTeX writes its bookmarks with these) as
// name -> destination array. They are in the /Names tree, in PDF 1.1 files in /Dests.
function namedDestinations(src) {
  const dests = new Map()
  const add = (name, value) => {
    const dest = value instanceof PDFDict ? value.lookup(PDFName.of('D')) : value
    if (dest instanceof PDFArray) dests.set(nameKey(name), dest)
  }

  const old = src.catalog.lookup(PDFName.of('Dests'))
  if (old instanceof PDFDict) old.keys().forEach((name) => add(name, old.lookup(name)))

  const seen = new Set()
  const walk = (node) => {
    if (!(node instanceof PDFDict) || seen.has(node)) return
    seen.add(node)
    const names = node.lookup(PDFName.of('Names'))
    if (names instanceof PDFArray) {
      for (let i = 0; i + 1 < names.size(); i += 2) add(names.lookup(i), names.lookup(i + 1))
    }
    const kids = node.lookup(PDFName.of('Kids'))
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i))
  }
  const names = src.catalog.lookup(PDFName.of('Names'))
  if (names instanceof PDFDict) walk(names.lookup(PDFName.of('Dests')))
  return dests
}

// Resolve a bookmark destination (array or name, direct or in a GoTo action) to the page ref it points at.
function destPageRef(item, named) {
  let dest = item.lookup(PDFName.of('Dest'))
  if (!dest) {
    const action = item.lookup(PDFName.of('A'))
    if (action instanceof PDFDict && action.lookup(PDFName.of('S')) === PDFName.of('GoTo')) {
      dest = action.lookup(PDFName.of('D'))
    }
  }
  if (dest && !(dest instanceof PDFArray)) dest = named.get(nameKey(dest))
  const target = dest?.size() ? dest.get(0) : null
  return target instanceof PDFRef ? target : null
}

// Read the top-level bookmarks (outline entries) as { title, pageIndex }, in document order.
// Entries we can't resolve to a concrete page ref are skipped.
function topLevelBookmarks(src) {
  const outlines = src.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict)
  if (!outlines) return []
  const refKey = (ref) => `${ref.objectNumber}R${ref.generationNumber}`
  const pageIndexByRef = new Map()
  src.getPages().forEach((page, index) => pageIndexByRef.set(refKey(page.ref), index))

  const named = namedDestinations(src)
  const bookmarks = []
  const seen = new Set()
  let itemRef = outlines.get(PDFName.of('First'))
  while (itemRef instanceof PDFRef && !seen.has(refKey(itemRef))) {
    seen.add(refKey(itemRef))
    const item = src.context.lookup(itemRef, PDFDict)
    if (!item) break
    const pageRef = destPageRef(item, named)
    const pageIndex = pageRef ? pageIndexByRef.get(refKey(pageRef)) : undefined
    if (pageIndex != null) {
      const title = item.get(PDFName.of('Title'))
      bookmarks.push({
        title:
          title && typeof title.decodeText === 'function'
            ? title.decodeText()
            : `Bookmark ${bookmarks.length + 1}`,
        pageIndex,
      })
    }
    itemRef = item.get(PDFName.of('Next'))
  }
  return bookmarks
}

/**
 * @param {File} file
 * @param {{mode:'explode'|'ranges'|'size'|'bookmarks'|'everyN'|'text'|'half', ranges?:string, sizeMb?:number, everyN?:number, phrase?:string, caseSensitive?:boolean, halfKind?:'pages'|'slice'}} opts
 * @returns {Promise<{filename:string, blob:Blob}[]>}
 */
export async function splitPdf(file, opts, onProgress) {
  const {
    mode = 'explode',
    ranges = '',
    sizeMb = 5,
    everyN = 2,
    phrase = '',
    caseSensitive = false,
    halfKind = 'pages',
  } = opts || {}
  let src
  try {
    src = await PDFDocument.load(await file.arrayBuffer())
  } catch {
    throw new Error('Could not read this PDF. Encrypted PDFs are not supported.')
  }
  const total = src.getPageCount()
  const base = baseName(file.name)
  const results = []

  if (mode === 'text') {
    const trimmed = String(phrase ?? '').trim()
    if (!trimmed) throw new Error('Enter a phrase to split on.')
    const { extractPdfText } = await import('../../lib/extractText.js')
    const pageTexts = await extractPdfText(file, (v, msg) => onProgress?.(v * 0.6, msg))
    const hasAnyText = pageTexts.some((t) => t && t.trim().length > 0)
    if (!hasAnyText) {
      throw new Error('No text layer found in this PDF. Scanned/image PDFs cannot be split by text.')
    }
    const groups = groupPagesByText(pageTexts, trimmed, { caseSensitive })
    if (!groups.length) {
      throw new Error(`No page contains "${trimmed}".`)
    }
    for (let g = 0; g < groups.length; g++) {
      onProgress?.(0.6 + (g / groups.length) * 0.4, `Building file ${g + 1} of ${groups.length}…`)
      const blob = await subsetPdf(src, groups[g])
      const first = groups[g][0] + 1
      const last = groups[g][groups[g].length - 1] + 1
      const span = first === last ? `page${first}` : `pages${first}-${last}`
      results.push({ filename: `${base}-part${String(g + 1).padStart(2, '0')}-${span}.pdf`, blob })
    }
  } else if (mode === 'half') {
    if (halfKind === 'slice') {
      const blob = await slicePagesInHalf(src, total, onProgress)
      results.push({ filename: `${base}-sliced.pdf`, blob })
    } else {
      if (total < 2) {
        throw new Error(
          'This PDF has only 1 page and cannot be split into two files. Try slicing each page down the middle instead.',
        )
      }
      const mid = Math.ceil(total / 2)
      const firstHalf = Array.from({ length: mid }, (_, k) => k)
      const secondHalf = Array.from({ length: total - mid }, (_, k) => mid + k)
      onProgress?.(0.25, `Building first half (pages 1-${mid})…`)
      results.push({ filename: `${base}-part1-pages1-${mid}.pdf`, blob: await subsetPdf(src, firstHalf) })
      onProgress?.(0.75, `Building second half (pages ${mid + 1}-${total})…`)
      results.push({
        filename: `${base}-part2-pages${mid + 1}-${total}.pdf`,
        blob: await subsetPdf(src, secondHalf),
      })
    }
  } else if (mode === 'size') {
    const limitBytes = Math.max(0.05, Number(sizeMb) || 0) * 1024 * 1024
    const groups = await packBySize(src, total, limitBytes, onProgress)
    for (let g = 0; g < groups.length; g++) {
      const blob = await subsetPdf(src, groups[g])
      const over = blob.size > limitBytes ? '-oversize' : ''
      results.push({ filename: `${base}-part${String(g + 1).padStart(2, '0')}${over}.pdf`, blob })
    }
  } else if (mode === 'bookmarks') {
    const bookmarks = topLevelBookmarks(src)
    if (!bookmarks.length) {
      throw new Error('This PDF has no top-level bookmarks to split on.')
    }
    // The cover, contents and the like come before the first bookmark. Keep them in a file of their own.
    const front = Math.min(...bookmarks.map((bookmark) => bookmark.pageIndex))
    if (front > 0) {
      const blob = await subsetPdf(
        src,
        Array.from({ length: front }, (_, k) => k),
      )
      results.push({ filename: `${base}-00-front.pdf`, blob })
    }
    for (let b = 0; b < bookmarks.length; b++) {
      onProgress?.(b / bookmarks.length, `Building chapter ${b + 1} of ${bookmarks.length}…`)
      const start = bookmarks[b].pageIndex
      const end = b + 1 < bookmarks.length ? bookmarks[b + 1].pageIndex : total
      const pageIndices = []
      for (let p = start; p < end; p++) pageIndices.push(p)
      if (!pageIndices.length) continue
      const blob = await subsetPdf(src, pageIndices)
      const slug = (bookmarks[b].title || `chapter-${b + 1}`).replace(/[^\w-]+/g, '_').slice(0, 60)
      results.push({ filename: `${base}-${String(b + 1).padStart(2, '0')}-${slug}.pdf`, blob })
    }
  } else if (mode === 'everyN') {
    const n = Math.floor(Number(everyN))
    if (!Number.isFinite(n) || n < 1) throw new Error('Pages per file must be a whole number of 1 or more.')
    const groups = []
    for (let i = 0; i < total; i += n)
      groups.push(Array.from({ length: Math.min(n, total - i) }, (_, k) => i + k))
    for (let g = 0; g < groups.length; g++) {
      onProgress?.(g / groups.length, `Building file ${g + 1} of ${groups.length}…`)
      const blob = await subsetPdf(src, groups[g])
      const first = groups[g][0] + 1
      const last = groups[g][groups[g].length - 1] + 1
      const span = first === last ? `page${first}` : `pages${first}-${last}`
      results.push({ filename: `${base}-${span}.pdf`, blob })
    }
  } else if (mode === 'explode') {
    for (let i = 0; i < total; i++) {
      onProgress?.(i / total, `Extracting page ${i + 1} of ${total}…`)
      const blob = await subsetPdf(src, [i])
      results.push({ filename: `${base}-p${String(i + 1).padStart(3, '0')}.pdf`, blob })
    }
  } else {
    // Each comma-separated group becomes its own output file.
    const groups = ranges
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!groups.length) throw new Error('Enter one or more page ranges, e.g. "1-3, 4-6".')
    for (let g = 0; g < groups.length; g++) {
      onProgress?.(g / groups.length, `Building file ${g + 1} of ${groups.length}…`)
      const pages = parsePageRanges(groups[g], total)
      if (!pages.length) throw new Error(`Range "${groups[g]}" has no valid pages (document has ${total}).`)
      const blob = await subsetPdf(
        src,
        pages.map((p) => p - 1),
      )
      results.push({ filename: `${base}-${groups[g].replace(/[^0-9-]/g, '_')}.pdf`, blob })
    }
  }
  onProgress?.(1, 'Done')
  return results
}
