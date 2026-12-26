import { cleanText } from './textEngine.js'

// Turns the cells of one sheet into pages of positioned boxes. Pure geometry: no
// PDF or browser APIs. Lengths are in points; y runs down from the top of the body.

export const BASE_FONT_SIZE = 9
export const MIN_FIT_FONT_SIZE = 4
const LINE_HEIGHT = 1.35 // em
const PAD_X = 3.5 / BASE_FONT_SIZE // em
const PAD_Y = 2 / BASE_FONT_SIZE // em
const MIN_COL = 2.2 // em
const MAX_TEXT_COL = 24 // em; longer text wraps, unless the page has room to spare
const MAX_BLANK_RUN = 20 // longer runs of blank rows or columns shrink to one

const EPS = 0.001

/** Positions printed for [first..last], leaving out hidden ones and shrinking long blank runs. */
export function visiblePositions(first, last, hidden, used) {
  const out = []
  let hiddenCount = 0
  let shrunk = false
  let blanks = []
  const flushBlanks = () => {
    if (blanks.length > MAX_BLANK_RUN) {
      shrunk = true
      out.push(blanks[0])
    } else out.push(...blanks)
    blanks = []
  }
  for (let i = first; i <= last; i++) {
    if (hidden.has(i)) hiddenCount++
    else if (used.has(i)) {
      flushBlanks()
      out.push(i)
    } else if (blanks.length <= MAX_BLANK_RUN) blanks.push(i)
  }
  flushBlanks()
  return { list: out, hiddenCount, shrunk }
}

/** Choose the scale and split the columns into groups that each fit one page width. */
export function planColumns(widths, usable, scaleOption) {
  const total = widths.reduce((a, b) => a + b, 0)
  let scale = Number(scaleOption) / 100
  if (scaleOption === 'fit') {
    scale = Math.max(MIN_FIT_FONT_SIZE / BASE_FONT_SIZE, Math.min(1, usable / total))
  }
  const max = usable / scale
  const bands = []
  let from = 0
  let sum = 0
  widths.forEach((w, i) => {
    if (i > from && sum + w > max + EPS) {
      bands.push({ from, to: i })
      from = i
      sum = 0
    }
    sum += w
  })
  bands.push({ from, to: widths.length })
  return { scale, bands }
}

/**
 * Share out the page width that is left over among the columns that would wrap,
 * narrowest wish first, so that long text does not make needlessly tall rows.
 */
export function widenColumns(widths, wishes, available) {
  const out = [...widths]
  let spare = available - out.reduce((a, b) => a + b, 0)
  const wrapping = out.map((_, i) => i).filter((i) => wishes[i] > out[i] + EPS)
  wrapping.sort((a, b) => wishes[a] - out[a] - (wishes[b] - out[b]))
  wrapping.forEach((c, i) => {
    const extra = Math.max(0, Math.min(wishes[c] - out[c], spare / (wrapping.length - i)))
    out[c] += extra
    spare -= extra
  })
  return out
}

function headerRowCount(sheet, rowList, option) {
  let count = Number(option) || 0
  if (option === 'auto') {
    count = sheet.frozenRows ? rowList.filter((r) => r < sheet.frozenRows).length : 1
  }
  return Math.min(count, rowList.length)
}

/**
 * @param {object} sheet from readSheet()
 * @param {{width:number, height:number}} body printable area of a page
 * @param {{scale:'fit'|number, headerRows:'auto'|number}} opts
 * @param {{width:Function, wrap:Function}} text measuring, in ems
 * @returns {null | object} null when the sheet has nothing to print
 */
export function layoutSheet(sheet, body, opts, text) {
  // ── What is printed ───────────────────────────────────────────────────────
  const usedRows = new Set()
  const usedCols = new Set()
  for (const [r, cells] of sheet.rows) {
    for (const [c, cell] of cells) {
      if (!cell.text.trim()) continue
      usedRows.add(r)
      usedCols.add(c)
    }
  }
  if (!usedRows.size) return null

  let [r0, r1, c0, c1] = [Infinity, -1, Infinity, -1]
  for (const r of usedRows) [r0, r1] = [Math.min(r0, r), Math.max(r1, r)]
  for (const c of usedCols) [c0, c1] = [Math.min(c0, c), Math.max(c1, c)]
  // Merges that hold text may reach past the last filled cell.
  const merges = sheet.merges.filter((m) => sheet.rows.get(m.r0)?.get(m.c0)?.text.trim())
  for (const m of merges) [r1, c1] = [Math.max(r1, m.r1), Math.max(c1, m.c1)]

  const rows = visiblePositions(r0, r1, sheet.hiddenRows, usedRows)
  const cols = visiblePositions(c0, c1, sheet.hiddenCols, usedCols)
  const summary = {
    hiddenRows: rows.hiddenCount,
    hiddenCols: cols.hiddenCount,
    shrunk: rows.shrunk || cols.shrunk,
  }
  if (!rows.list.length || !cols.list.length) return { ...summary, pages: [], bands: [] }

  // ── Boxes: one per filled cell or merged area ─────────────────────────────
  const colAt = new Map(cols.list.map((c, i) => [c, i]))
  const span = (list, from, to) => {
    const inside = []
    list.forEach((v, i) => v >= from && v <= to && inside.push(i))
    return inside.length ? [inside[0], inside.at(-1)] : null
  }
  const boxesByRow = rows.list.map(() => [])
  const covered = new Map() // row position -> column positions inside a merge
  const addBox = (cell, top, bottom, left, right) => {
    const box = { ...cell, text: cleanText(cell.text), top, bottom, left, right }
    boxesByRow[top].push(box)
    return box
  }

  const merged = []
  const inMerge = new Map() // sheet row -> [[c0, c1], …]
  for (const m of merges) {
    for (let r = m.r0; r <= Math.min(m.r1, r1); r++) {
      if (!inMerge.has(r)) inMerge.set(r, [])
      inMerge.get(r).push([m.c0, m.c1])
    }
    const rowSpan = span(rows.list, m.r0, m.r1)
    const colSpan = span(cols.list, m.c0, m.c1)
    if (!rowSpan || !colSpan) continue
    for (let r = rowSpan[0]; r <= rowSpan[1]; r++) {
      if (!covered.has(r)) covered.set(r, new Set())
      for (let c = colSpan[0]; c <= colSpan[1]; c++) covered.get(r).add(c)
    }
    merged.push(addBox(sheet.rows.get(m.r0).get(m.c0), ...rowSpan, ...colSpan))
  }
  rows.list.forEach((r, i) => {
    for (const [c, cell] of sheet.rows.get(r) || []) {
      if (!colAt.has(c) || inMerge.get(r)?.some(([a, b]) => c >= a && c <= b)) continue
      addBox(cell, i, i, colAt.get(c), colAt.get(c))
    }
  })

  // ── Repeated header rows ──────────────────────────────────────────────────
  let headerCount = headerRowCount(sheet, rows.list, opts.headerRows)
  for (let grown = headerCount > 0; grown;) {
    grown = false
    for (const box of merged) {
      if (box.top < headerCount && box.bottom >= headerCount) {
        headerCount = box.bottom + 1
        grown = true
      }
    }
  }
  if (!sheet.hasStyles) {
    // Cell styles are not available, so at least make the header stand out.
    for (let r = 0; r < headerCount; r++) for (const box of boxesByRow[r]) box.bold = true
  }

  // ── Column widths (ems, then points) ──────────────────────────────────────
  const natural = (box) =>
    Math.max(...box.text.split('\n').map((line) => text.width(line, box))) + PAD_X * 2 + EPS
  let em = cols.list.map(() => MIN_COL)
  const wishes = [...em] // widths at which nothing would wrap
  for (const boxes of boxesByRow) {
    for (const box of boxes) {
      if (box.left !== box.right || !box.text) continue
      const wish = natural(box)
      const want = box.keepWhole ? wish : Math.min(MAX_TEXT_COL, wish)
      if (want > em[box.left]) em[box.left] = want
      if (wish > wishes[box.left]) wishes[box.left] = wish
    }
  }
  for (const box of merged) {
    if (!box.keepWhole) continue
    let have = 0
    for (let c = box.left; c <= box.right; c++) have += em[c]
    em[box.right] += Math.max(0, natural(box) - have)
  }
  const usable = body.width
  const requested = opts.scale === 'fit' ? 1 : Number(opts.scale) / 100
  em = widenColumns(em, wishes, usable / requested / BASE_FONT_SIZE - EPS)
  const { scale, bands } = planColumns(
    em.map((w) => w * BASE_FONT_SIZE),
    usable,
    opts.scale,
  )
  const size = BASE_FONT_SIZE * scale
  const colWidths = em.map((w) => Math.min(w * size, usable))
  for (const band of bands) {
    band.x = []
    let x = 0
    for (let c = band.from; c < band.to; c++) {
      band.x.push(x)
      x += colWidths[c]
    }
    band.x.push(x)
    band.first = cols.list[band.from]
    band.last = cols.list[band.to - 1]
  }

  // ── Wrap text and size the rows ───────────────────────────────────────────
  const bandOf = (c) => bands.find((b) => c < b.to)
  const lineH = size * LINE_HEIGHT
  const padY = size * PAD_Y
  const heights = rows.list.map(() => lineH + padY * 2)
  for (const boxes of boxesByRow) {
    for (const box of boxes) {
      const band = bandOf(box.left)
      const right = Math.min(box.right + 1, band.to) - band.from
      const width = band.x[right] - band.x[box.left - band.from]
      box.lines = box.text ? text.wrap(box.text, box, width / size - PAD_X * 2 + EPS) : []
      if (box.top === box.bottom) {
        heights[box.top] = Math.max(heights[box.top], box.lines.length * lineH + padY * 2)
      }
    }
  }
  const sum = (from, to) => {
    let total = 0
    for (let i = from; i <= to; i++) total += heights[i]
    return total
  }
  for (const box of merged) {
    if (box.top === box.bottom) continue
    heights[box.bottom] += Math.max(0, box.lines.length * lineH + padY * 2 - sum(box.top, box.bottom))
  }

  // ── Break into pages ──────────────────────────────────────────────────────
  let headerHeight = sum(0, headerCount - 1)
  const headerTooTall = headerCount > 0 && headerHeight > body.height / 2
  if (headerTooTall) headerCount = headerHeight = 0
  const space = body.height - headerHeight

  // Rows tied together by a vertical merge move to the next page together if they fit.
  const groupEnd = rows.list.map((_, i) => i)
  for (const box of merged) groupEnd[box.top] = Math.max(groupEnd[box.top], box.bottom)

  const pages = []
  let page = null
  let y = 0
  const newPage = () => {
    page = { bodyTop: headerCount ? headerHeight : 0, strips: [] }
    pages.push(page)
    y = page.bodyTop
  }
  const header = []
  for (let r = 0, top = 0; r < headerCount; r++) {
    header.push({ row: r, y: top, height: heights[r] })
    top += heights[r]
  }

  const sliceHeight = Math.max(1, Math.floor((space - padY * 2) / lineH)) * lineH + padY * 2
  for (let r = headerCount; r < rows.list.length; r++) {
    if (!page) newPage()
    let end = groupEnd[r]
    for (let i = r; i <= end; i++) end = Math.max(end, groupEnd[i])
    const together = sum(r, end)
    const free = body.height - y
    if (y > page.bodyTop && heights[r] > free + EPS) newPage()
    else if (y > page.bodyTop && together > free + EPS && together <= space + EPS) newPage()

    // A row taller than a page is cut into slices of whole lines.
    let left = heights[r]
    while (left > space + EPS) {
      page.strips.push({ row: r, y, height: sliceHeight, continues: true })
      left -= sliceHeight - padY * 2
      newPage()
    }
    page.strips.push({ row: r, y, height: left })
    y += left
  }
  if (!page) newPage() // the sheet is only header rows

  return {
    ...summary,
    pages,
    header,
    bands,
    size,
    lineH,
    padX: size * PAD_X,
    padY,
    covered,
    boxesByRow,
    headerTooTall,
    headerCount,
  }
}

/**
 * Yields the boxes to draw on each page, in order: { page, segments }, where a
 * segment says where the box sits and which of its lines go there. A box that is
 * cut by a page break carries on with its next line on the following page.
 */
export function* pageSegments(layout) {
  const { header, boxesByRow, lineH, padY } = layout
  const spanning = new Map() // row -> merged boxes that started in an earlier row
  for (const box of boxesByRow.flat()) {
    for (let r = box.top + 1; r <= box.bottom; r++) {
      if (!spanning.has(r)) spanning.set(r, [])
      spanning.get(r).push(box)
    }
  }

  const collect = (strips) => {
    const found = new Map()
    for (const strip of strips) {
      for (const box of [...boxesByRow[strip.row], ...(spanning.get(strip.row) || [])]) {
        if (!found.has(box)) found.set(box, { box, y: strip.y, height: 0, done: false })
        const segment = found.get(box)
        segment.height += strip.height
        segment.done = strip.row === box.bottom && !strip.continues
      }
    }
    return [...found.values()]
  }

  const headerSegments = collect(header).map((s) => ({ ...s, from: 0, to: s.box.lines.length }))
  const shown = new Map() // box -> lines already printed on earlier pages
  for (const page of layout.pages) {
    const segments = collect(page.strips).map((segment) => {
      const total = segment.box.lines.length
      const from = shown.get(segment.box) || 0
      const room = Math.max(1, Math.floor((segment.height - padY * 2) / lineH + EPS))
      const to = segment.done ? total : Math.min(total, from + room)
      if (!segment.done) shown.set(segment.box, to)
      return { ...segment, from, to }
    })
    yield { page, segments: [...headerSegments, ...segments] }
  }
}
