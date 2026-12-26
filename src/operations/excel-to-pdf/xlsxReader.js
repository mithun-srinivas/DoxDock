import { BUILT_IN_FORMATS, formatText, formatValue } from './numberFormat.js'
import { walkXml } from './xml.js'

// Reads the parts of an .xlsx or .xlsm that a printed page needs.

const isOn = (value) => value !== undefined && value !== '0' && value !== 'false'

/** Excel writes characters that XML does not allow as _x000D_. */
const unescapeText = (text) =>
  text.includes('_x')
    ? text.replace(/_x([0-9a-f]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    : text

// ── Finding the parts ────────────────────────────────────────────────────────

const folderOf = (path) => path.slice(0, path.lastIndexOf('/') + 1)

/** Relationships of a part: [{ id, type, path }] */
async function relationships(zip, part) {
  const folder = folderOf(part)
  const file = `${folder}_rels/${part.slice(folder.length)}.rels`
  const found = []
  if (!zip.has(file)) return found
  walkXml(await zip.text(file), {
    open(name, { Id, Type = '', Target = '', TargetMode }) {
      if (name !== 'Relationship' || TargetMode === 'External') return
      const path = new URL(Target, `zip:///${folder}`).pathname
      found.push({ id: Id, type: Type.slice(Type.lastIndexOf('/') + 1), path: decodeURI(path) })
    },
  })
  return found
}

/** The workbook part: its sheets in tab order, and where styles and shared text are. */
export async function openXlsx(zip) {
  const root = (await relationships(zip, '')).find((r) => r.type === 'officeDocument')
  const path = root?.path ?? 'xl/workbook.xml'
  const rels = await relationships(zip, path.replace(/^\//, ''))
  const book = { zip, sheets: [], date1904: false }
  walkXml(await zip.text(path), {
    open(name, attrs) {
      if (name === 'workbookPr') book.date1904 = isOn(attrs.date1904)
      if (name !== 'sheet') return
      const id = attrs['r:id'] ?? Object.entries(attrs).find(([key]) => key.endsWith(':id'))?.[1]
      const rel = rels.find((r) => r.id === id)
      if (rel?.type !== 'worksheet') return // chart sheets have no cells
      const hidden = attrs.state === 'hidden' || attrs.state === 'veryHidden'
      book.sheets.push({ name: unescapeText(attrs.name ?? ''), hidden, path: rel.path })
    },
  })
  for (const type of ['styles', 'sharedStrings', 'theme']) {
    const part = rels.find((r) => r.type === type)?.path
    if (part && zip.has(part)) book[type] = part
  }
  return book
}

async function readSharedText({ zip, sharedStrings }) {
  const list = []
  if (!sharedStrings) return list
  let phonetic = 0
  let inText = false
  walkXml(await zip.text(sharedStrings), {
    open(name) {
      if (name === 'si') list.push('')
      else if (name === 'rPh') phonetic++
      else if (name === 't') inText = !phonetic
    },
    text(value) {
      if (inText) list[list.length - 1] += value
    },
    close(name) {
      if (name === 'rPh') phonetic--
      else if (name === 't') inText = false
    },
  })
  return list.map(unescapeText)
}

// ── Colours ──────────────────────────────────────────────────────────────────

// The classic palette, indexes 8 to 63 (ECMA-376, 18.8.27). 0 to 7 repeat the first eight.
const PALETTE = (
  '000000ffffffff000000ff000000ffffff00ff00ff00ffff800000008000000080808000800080008080c0c0c0808080' +
  '9999ff993366ffffccccffff660066ff80800066ccccccff000080ff00ffffff0000ffff8000808000000080800000ff' +
  '00ccffccffffccffccffff9999ccffff99cccc99ffffcc993366ff33cccc99cc00ffcc00ff9900ff6600666699969696' +
  '003366339966003300333300993300993366333399333333'
).match(/.{6}/g)

// Excel counts light before dark, unlike the theme file.
const THEME_ORDER = 'lt1 dk1 lt2 dk2 accent1 accent2 accent3 accent4 accent5 accent6 hlink folHlink'.split(
  ' ',
)

async function readTheme({ zip, theme }) {
  const colors = {}
  if (!theme) return colors
  let slot
  walkXml(await zip.text(theme), {
    open(name, { val, lastClr }) {
      if (THEME_ORDER.includes(name)) slot = name
      else if (slot && !colors[slot] && (name === 'srgbClr' || name === 'sysClr'))
        colors[slot] = lastClr ?? val
    },
    close(name) {
      if (name === slot) slot = undefined
    },
  })
  return colors
}

/** Make a colour lighter (tint > 0) or darker (tint < 0): only its HSL lightness changes. */
export function applyTint(hex, tint) {
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(...rgb)
  const min = Math.min(...rgb)
  const light = (max + min) / 2
  const target = tint < 0 ? light * (1 + tint) : light + (1 - light) * tint
  // Hue and saturation stay the same when each channel keeps its share of the range.
  const room = (l) => 1 - Math.abs(2 * l - 1)
  const stretch = room(light) ? room(target) / room(light) : 0
  return rgb
    .map((c) => Math.round(Math.min(1, Math.max(0, target + (c - light) * stretch)) * 255))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')
}

function colorReader(theme, custom) {
  return ({ rgb, theme: slot, indexed, tint }) => {
    let hex
    if (rgb) hex = rgb.slice(-6)
    else if (slot !== undefined) hex = theme[THEME_ORDER[slot]]
    else if (indexed !== undefined) {
      const n = Number(indexed)
      hex = custom[n] ?? PALETTE[n < 8 ? n : n - 8] ?? { 64: '000000', 65: 'ffffff' }[n]
    }
    if (!/^[0-9a-f]{6}$/i.test(hex ?? '')) return undefined
    return Number(tint) ? applyTint(hex, Number(tint)) : hex.toLowerCase()
  }
}

// ── Styles ───────────────────────────────────────────────────────────────────

/** One entry per cell style: { numFmt, bold, italic, color, fill, align } */
async function readStyles(book) {
  if (!book.styles) return []
  const theme = await readTheme(book)
  const formats = { ...BUILT_IN_FORMATS }
  const palette = []
  const fonts = []
  const fills = []
  const styles = []
  const path = []
  walkXml(await book.zip.text(book.styles), {
    open(name, attrs) {
      const parent = path.at(-1)
      path.push(name)
      if (name === 'numFmt' && parent === 'numFmts') formats[attrs.numFmtId] = attrs.formatCode
      else if (name === 'rgbColor') palette.push(attrs.rgb?.slice(-6))
      else if (parent === 'fonts') fonts.push({})
      else if (parent === 'fills') fills.push({})
      else if (parent === 'font' && path.at(-3) === 'fonts') {
        const on = attrs.val === undefined || isOn(attrs.val)
        if (name === 'b') fonts.at(-1).bold = on
        else if (name === 'i') fonts.at(-1).italic = on
        else if (name === 'color') fonts.at(-1).color = attrs
      } else if (name === 'patternFill' && path.at(-3) === 'fills')
        fills.at(-1).solid = attrs.patternType === 'solid'
      else if (name === 'fgColor' && path.at(-4) === 'fills') fills.at(-1).color = attrs
      else if (name === 'xf' && parent === 'cellXfs') styles.push(attrs)
      else if (name === 'alignment' && path.at(-3) === 'cellXfs') styles.at(-1).align = attrs.horizontal
    },
    close() {
      path.pop()
    },
  })
  const colorOf = colorReader(theme, palette)
  return styles.map(({ numFmtId = '0', fontId = '0', fillId = '0', align }) => {
    const { bold, italic, color } = fonts[fontId] ?? {}
    const fill = fills[fillId]
    const code = formats[numFmtId]
    return {
      numFmt: code && code.toLowerCase() !== 'general' ? code : undefined,
      bold: Boolean(bold),
      italic: Boolean(italic),
      color: color && colorOf(color),
      fill: fill?.solid && fill.color ? colorOf(fill.color) : undefined,
      align,
    }
  })
}

// ── Cells ────────────────────────────────────────────────────────────────────

/** "BC12" -> 54, zero-based */
export function columnIndex(ref) {
  let n = 0
  for (let i = 0; i < ref.length; i++) {
    const code = ref.charCodeAt(i) & ~32
    if (code < 65 || code > 90) break
    n = n * 26 + code - 64
  }
  return n - 1
}

/** Dates may also be stored as text: 2026-01-31T10:30:00 */
function serialFromIso(text, date1904) {
  const time = Date.parse(/T/.test(text) && !/(Z|[+-]\d\d:?\d\d)$/.test(text) ? `${text}Z` : text)
  const days = time / 86400000 + 25569
  return date1904 ? days - 1462 : days
}

function cellValue({ type, raw, inline }, book, shared) {
  if (type === 'inlineStr') return { value: unescapeText(inline) }
  if (raw === undefined) return { value: null }
  if (type === 's') return { value: shared[Number(raw)] ?? '' }
  if (type === 'str') return { value: unescapeText(raw) }
  if (type === 'b') return { value: raw.trim() === '1' || raw.trim() === 'true' }
  if (type === 'e') return { value: raw, error: true }
  if (raw.trim() === '') return { value: null }
  const number = type === 'd' ? serialFromIso(raw.trim(), book.date1904) : Number(raw)
  return { value: Number.isFinite(number) ? number : raw }
}

function shown(value, format, date1904) {
  if (typeof value === 'number') return formatValue(value, format, date1904)
  return typeof value === 'boolean' ? String(value).toUpperCase() : formatText(value, format)
}

/**
 * Read one sheet and call `onCell(row, column, cell)` for every cell that has a
 * value, a formula or a fill. Rows and columns are zero-based.
 */
export async function readXlsxSheet(book, name, onCell, onRow) {
  const [shared, styles] = [await readSharedText(book), await readStyles(book)]
  const info = { merges: [], hiddenRows: new Set(), hiddenCols: new Set(), frozenRows: 0, hasStyles: true }
  const { path } = book.sheets.find((s) => s.name === name)

  let row = -1
  let column = -1
  let cell = null
  let into = null // which part of the cell the text belongs to
  walkXml(await book.zip.text(path), {
    open(tag, attrs) {
      switch (tag) {
        case 'row':
          row = attrs.r ? Number(attrs.r) - 1 : row + 1
          column = -1
          if (isOn(attrs.hidden)) info.hiddenRows.add(row)
          onRow?.(row)
          break
        case 'c':
          column = attrs.r ? columnIndex(attrs.r) : column + 1
          cell = { type: attrs.t, style: styles[attrs.s ?? 0] ?? {}, inline: '' }
          break
        case 'f':
          if (cell) cell.formula = true
          break
        case 'v':
          if (cell) [into, cell.raw] = ['raw', '']
          break
        case 't':
          if (cell && into !== 'phonetic') into = 'inline'
          break
        case 'rPh':
          into = 'phonetic'
          break
        case 'col':
          if (isOn(attrs.hidden)) {
            for (let c = Number(attrs.min); c <= Math.min(attrs.max, 16384); c++) info.hiddenCols.add(c - 1)
          }
          break
        case 'pane':
          if (attrs.state?.startsWith('frozen')) info.frozenRows = Math.floor(Number(attrs.ySplit)) || 0
          break
        case 'mergeCell':
          info.merges.push(attrs.ref)
          break
      }
    },
    text(value) {
      if (into === 'raw' || into === 'inline') cell[into] += value
    },
    close(tag) {
      if (tag === 'v' || tag === 'rPh' || (tag === 't' && into === 'inline')) into = null
      if (tag !== 'c') return
      const { value, error } = cellValue(cell, book, shared)
      const { style, formula } = cell
      cell = null
      if (value === null && !formula && !style.fill) return
      onCell(row, column, {
        value,
        error,
        style,
        missing: value === null && Boolean(formula),
        formatted: value === null || error ? undefined : shown(value, style.numFmt, book.date1904),
      })
    },
  })
  return info
}
