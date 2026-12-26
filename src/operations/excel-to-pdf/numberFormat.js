// Turns a stored number into the text a spreadsheet shows, from its number format.

/** Formats that a file refers to by number only (ECMA-376, 18.8.30), as shown in English. */
export const BUILT_IN_FORMATS = {
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  5: '"$"#,##0_);\\("$"#,##0\\)',
  6: '"$"#,##0_);[Red]\\("$"#,##0\\)',
  7: '"$"#,##0.00_);\\("$"#,##0.00\\)',
  8: '"$"#,##0.00_);[Red]\\("$"#,##0.00\\)',
  9: '0%',
  10: '0.00%',
  11: '0.00E+00',
  12: '# ?/?',
  13: '# ??/??',
  14: 'm/d/yyyy',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'm/d/yyyy h:mm',
  37: '#,##0_);\\(#,##0\\)',
  38: '#,##0_);[Red]\\(#,##0\\)',
  39: '#,##0.00_);\\(#,##0.00\\)',
  40: '#,##0.00_);[Red]\\(#,##0.00\\)',
  41: '_(* #,##0_);_(* \\(#,##0\\);_(* "-"_);_(@_)',
  42: '_("$"* #,##0_);_("$"* \\(#,##0\\);_("$"* "-"_);_(@_)',
  43: '_(* #,##0.00_);_(* \\(#,##0.00\\);_(* "-"??_);_(@_)',
  44: '_("$"* #,##0.00_);_("$"* \\(#,##0.00\\);_("$"* "-"??_);_(@_)',
  45: 'mm:ss',
  46: '[h]:mm:ss',
  47: 'mm:ss.0',
  48: '##0.0E+0',
  49: '@',
}

const MONTHS = 'January February March April May June July August September October November December'.split(
  ' ',
)
const DAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ')

/** What Excel shows for a date that no calendar has. */
const NO_DATE = '######'
const LAST_DAY = 2958465 // 31 December 9999

// ── Reading a format ─────────────────────────────────────────────────────────

// Quoted text, \x, _x (a space as wide as x), *x (fill), [..], then the symbols.
const TOKENS =
  /"([^"]*)"?|\\([\s\S])|_[\s\S]?|\*[\s\S]?|\[([^\]]*)\]|General|AM\/PM|A\/P|E[+-]|y+|m+|d+|h+|s+|;|[\s\S]/giu

function readBracket(inside, section) {
  const condition = /^(<=|>=|<>|<|>|=)\s*(-?[\d.]+(?:E[+-]?\d+)?)$/i.exec(inside)
  if (condition) section.when = { op: condition[1], limit: Number(condition[2]) }
  else if (/^(h+|m+|s+)$/i.test(inside)) {
    section.date = true
    section.tokens.push({ type: `[${inside[0].toLowerCase()}]`, width: inside.length })
  } else if (inside[0] === '$')
    section.tokens.push({ type: 'text', text: inside.slice(1).replace(/-[^-]*$/, '') })
  // Anything else is a colour such as [Red], which a cell's text does not carry.
}

function parseFormat(code) {
  const sections = [{ tokens: [] }]
  for (const [whole, quoted, escaped, bracket] of code.matchAll(TOKENS)) {
    const section = sections.at(-1)
    const add = (type, extra) => section.tokens.push({ type, ...extra })
    const lower = whole.toLowerCase()
    if (whole === ';') sections.push({ tokens: [] })
    else if (quoted !== undefined || escaped !== undefined) add('text', { text: quoted ?? escaped })
    else if (whole[0] === '_') add('text', { text: ' ' })
    else if (whole[0] === '*') continue
    else if (bracket !== undefined) readBracket(bracket, section)
    else if (lower === 'general') add('general')
    else if (lower === 'am/pm' || lower === 'a/p') add('ampm', { short: lower === 'a/p' })
    else if (/^e[+-]$/.test(lower)) add('exponent', { plus: whole[1] === '+' })
    else if (/^[ymdhs]/.test(lower)) {
      section.date = true
      add(lower[0], { width: whole.length })
    } else if (/^[0#?]$/.test(whole)) add('digit', { pad: whole })
    else if (whole === '.') add('point')
    else if ('%,/@'.includes(whole)) add(whole)
    else add('text', { text: whole })
  }
  sections.forEach((section) => section.date && prepareDate(section))
  return sections
}

/** "m" means minutes next to hours or seconds; ".00" after seconds is part of them. */
function prepareDate(section) {
  const parts = section.tokens.filter((t) => /^\[?[ymdhs]/.test(t.type))
  parts.forEach((token, i) => {
    if (token.type !== 'm' || token.width > 2) return
    if (/h/.test(parts[i - 1]?.type) || /s/.test(parts[i + 1]?.type)) token.type = 'minute'
  })
  section.decimals = 0
  section.tokens.forEach((token, i) => {
    if (token.type !== 'point' || section.tokens[i + 1]?.pad !== '0') return
    let n = 0
    while (section.tokens[i + 1 + n]?.pad === '0') section.tokens[i + 1 + n++].type = 'skip'
    Object.assign(token, { type: 'fraction', width: n })
    section.decimals = n
  })
}

const cache = new Map()
function sectionsOf(code) {
  if (cache.size > 1000) cache.clear() // formats come from files, so keep this small
  if (!cache.has(code)) cache.set(code, parseFormat(code))
  return cache.get(code)
}

// ── Choosing a section ───────────────────────────────────────────────────────

const holds = ({ op, limit }, value) =>
  ({
    '<': value < limit,
    '<=': value <= limit,
    '>': value > limit,
    '>=': value >= limit,
    '=': value === limit,
    '<>': value !== limit,
  })[op]

const onlyNegative = (when) =>
  when && (when.op === '<' ? when.limit <= 0 : when.op === '<=' && when.limit < 0)

/** The section for a number, and whether that section already says "negative" by itself. */
function pickSection(sections, value) {
  const numeric = sections.slice(0, 3).filter((s) => !s.tokens.some((t) => t.type === '@'))
  const [first, second, third] = numeric.length ? numeric : sections
  if (first.when || second?.when) {
    if (first.when ? holds(first.when, value) : value > 0) {
      return { section: first, signed: Boolean(onlyNegative(first.when)) }
    }
    if (!second) return { section: null }
    if (second.when ? holds(second.when, value) : !third) {
      const restIsNegative = !second.when && first.when?.limit === 0 && first.when.op[0] === '>'
      return { section: second, signed: Boolean(onlyNegative(second.when)) || restIsNegative }
    }
    return { section: third ?? null, signed: false }
  }
  if (value < 0 && second) return { section: second, signed: true }
  if (value === 0 && third) return { section: third, signed: false }
  return { section: first, signed: false }
}

// ── Numbers ──────────────────────────────────────────────────────────────────

/**
 * A positive number as its first 15 significant digits, like a spreadsheet keeps it,
 * so that 1.005 rounds to 1.01. The value is 0.DIGITS x 10^point.
 */
function toDecimal(value) {
  const [mantissa, exponent] = value.toExponential(14).split('e')
  return { digits: mantissa.replace('.', ''), point: value === 0 ? 0 : Number(exponent) + 1 }
}

/** Round half up to `places` decimals. Returns the digits before and after the point. */
function roundDecimal({ digits, point }, places) {
  const keep = point + places
  let kept = keep > 0 ? digits.slice(0, keep).padEnd(keep, '0') : ''
  if (keep >= 0 && digits[keep] >= '5') kept = String(BigInt(kept || 0) + 1n).padStart(keep, '0')
  kept = kept.padStart(places, '0')
  const cut = kept.length - places
  return { whole: kept.slice(0, cut).replace(/^0+/, ''), decimals: kept.slice(cut) }
}

const blankFor = { 0: '0', '?': ' ', '#': '' }

/** Fill the places before the point from the right; text between them stays where it is. */
function fillWhole(tokens, whole, grouped) {
  const places = tokens.filter((t) => t.type === 'digit').length
  let left = places
  let used = 0
  let out = ''
  for (const token of tokens.toReversed()) {
    if (token.type !== 'digit') {
      out = (token.text ?? '') + out
      continue
    }
    left--
    // The first place takes all digits that are left.
    const take = left === 0 ? Math.max(1, whole.length - used) : 1
    for (let i = 0; i < take; i++) {
      const digit = whole[whole.length - 1 - used] ?? blankFor[token.pad]
      if (grouped && used && used % 3 === 0 && digit.trim()) out = `,${out}`
      out = digit + out
      used++
    }
  }
  return out
}

function fillDecimals(tokens, decimals) {
  const last = decimals.replace(/0+$/, '').length
  let i = 0
  return tokens
    .map((token) => {
      if (token.type !== 'digit') return token.text ?? ''
      const digit = i < last ? decimals[i] : blankFor[token.pad]
      i++
      return digit
    })
    .join('')
}

const isDigit = (token) => token.type === 'digit'

/** Commas between digits group thousands; commas after the last digit divide by 1,000. */
function readCommas(tokens) {
  const kept = []
  let grouped = false
  let thousands = 0
  tokens.forEach((token, i) => {
    if (token.type !== ',') return kept.push(token)
    if (!tokens.slice(0, i).some(isDigit)) return kept.push({ type: 'text', text: ',' })
    if (tokens.slice(i).some(isDigit)) grouped = true
    else thousands++
    return undefined
  })
  return { kept, grouped, thousands }
}

function formatFraction(tokens, value) {
  const slash = tokens.findIndex((t) => t.type === '/')
  let numStart = slash
  while (tokens[numStart - 1]?.type === 'digit') numStart--
  let denEnd = slash + 1
  const isDen = (t) => t && (t.type === 'digit' || /^\d$/.test(t.text))
  while (isDen(tokens[denEnd])) denEnd++
  const den = tokens.slice(slash + 1, denEnd)
  const wholeTokens = tokens.slice(0, numStart)
  const hasWhole = wholeTokens.some(isDigit)

  const whole = hasWhole ? Math.floor(value) : 0
  const rest = value - whole
  const fixed = den.map((t) => t.text ?? t.pad).join('')
  let best = { n: 0, d: 1 }
  if (/^\d+$/.test(fixed) && Number(fixed)) best = { n: Math.round(rest * fixed), d: Number(fixed) }
  else {
    let error = Infinity
    for (let d = 1; d < 10 ** Math.min(den.length, 4); d++) {
      const n = Math.round(rest * d)
      const off = Math.abs(rest - n / d)
      if (off < error - 1e-12) [best, error] = [{ n, d }, off]
    }
  }
  const carry = hasWhole && best.n === best.d ? 1 : 0
  const none = hasWhole && (best.n === 0 || carry)
  const width = slash - numStart
  const total = whole + carry
  const head = fillWhole(wholeTokens, total || none ? String(total) : '', false)
  const part = none
    ? ' '.repeat(width + 1 + den.length)
    : `${String(best.n).padStart(width)}/${String(best.d).padEnd(den.length)}`
  return (
    head +
    part +
    tokens
      .slice(denEnd)
      .map((t) => t.text ?? '')
      .join('')
  )
}

function formatNumber(tokens, value) {
  if (tokens.some((t) => t.type === '/') && tokens.some(isDigit)) return formatFraction(tokens, value)
  const percents = tokens.filter((t) => t.type === '%').length
  const plain = tokens.map((t) => (/^[%/]$/.test(t.type) ? { type: 'text', text: t.type } : t))
  const expAt = plain.findIndex((t) => t.type === 'exponent')
  const main = expAt < 0 ? plain : plain.slice(0, expAt)
  const pointAt = main.findIndex((t) => t.type === 'point')
  const { kept, grouped, thousands } = readCommas(pointAt < 0 ? main : main.slice(0, pointAt))
  // "0.00,," also divides; the commas then come after the decimals.
  const after = readCommas(pointAt < 0 ? [] : main.slice(pointAt + 1))
  const decimalTokens = after.kept
  const places = decimalTokens.filter(isDigit).length

  const decimal = toDecimal(value)
  decimal.point += 2 * percents - 3 * (thousands + after.thousands)

  let tail = ''
  if (expAt >= 0) {
    const step = Math.max(1, kept.filter(isDigit).length)
    const shift = (d) => (value === 0 ? 0 : Math.floor((d.point - 1) / step) * step)
    let exponent = shift(decimal)
    // Rounding 9.99 up to 10.0 moves the exponent.
    const rounded = roundDecimal({ ...decimal, point: decimal.point - exponent }, places).whole
    if (rounded.length > step) exponent += step
    decimal.point -= exponent
    const expTokens = plain.slice(expAt + 1)
    const sign = exponent < 0 ? '-' : plain[expAt].plus ? '+' : ''
    tail = `E${sign}${fillWhole(expTokens, String(Math.abs(exponent)), false)}`
  }
  const { whole, decimals } = roundDecimal(decimal, places)
  const head = fillWhole(kept, whole, grouped)
  return head + (pointAt < 0 ? '' : `.${fillDecimals(decimalTokens, decimals)}`) + tail
}

/** The General format: up to 11 characters, then 1.23457E+11. */
export function formatGeneral(value) {
  const size = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (size === 0) return '0'
  if (size >= 1e11 || size < 1e-4) {
    const [mantissa, exponent] = size.toExponential(5).split('e')
    return `${sign}${Number(mantissa)}E${exponent[0]}${exponent.slice(1).padStart(2, '0')}`
  }
  const { whole, decimals } = roundDecimal(toDecimal(size), Math.max(0, 10 - String(Math.floor(size)).length))
  const rest = decimals.replace(/0+$/, '')
  return `${sign}${whole || '0'}${rest && `.${rest}`}`
}

// ── Dates ────────────────────────────────────────────────────────────────────

/** Day 60 is 29 February 1900 in Excel, a day that never was. */
function calendar(days) {
  if (days === 60) return { year: 1900, month: 1, day: 29, weekday: 3 }
  if (days === 0) return { year: 1900, month: 0, day: 0, weekday: 6 }
  const date = new Date(Date.UTC(1899, 11, days < 60 ? 31 : 30) + days * 86400000)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth(),
    day: date.getUTCDate(),
    weekday: (days + 6) % 7,
  }
}

function formatDate({ tokens, decimals }, value) {
  // Round once, to the smallest unit shown, so that 59.9999 seconds carry over.
  const unit = 10 ** decimals
  const ticks = Math.round(value * 86400 * unit)
  const seconds = Math.floor(ticks / unit)
  const days = Math.floor(seconds / 86400)
  if (value < 0 || days > LAST_DAY) return NO_DATE
  const { year, month, day, weekday } = calendar(days)
  const hours = Math.floor(seconds / 3600) % 24
  const twelve = tokens.some((t) => t.type === 'ampm')
  const pad = (n, width) => String(n).padStart(width, '0')

  const show = {
    y: (w) => (w <= 2 ? pad(year % 100, 2) : String(year)),
    m: (w) => {
      if (w <= 2) return pad(month + 1, w)
      if (w === 5) return MONTHS[month][0]
      return w === 3 ? MONTHS[month].slice(0, 3) : MONTHS[month]
    },
    d: (w) => {
      if (w <= 2) return pad(day, w)
      return w === 3 ? DAYS[weekday].slice(0, 3) : DAYS[weekday]
    },
    h: (w) => pad(twelve ? hours % 12 || 12 : hours, Math.min(w, 2)),
    minute: (w) => pad(Math.floor(seconds / 60) % 60, w),
    s: (w) => pad(seconds % 60, Math.min(w, 2)),
    fraction: (w) => `.${pad(ticks % unit, w)}`,
    '[h]': (w) => pad(Math.floor(seconds / 3600), w),
    '[m]': (w) => pad(Math.floor(seconds / 60), w),
    '[s]': (w) => pad(seconds, w),
  }
  return tokens
    .map((token) => {
      if (show[token.type]) return show[token.type](token.width)
      if (token.type === 'ampm') {
        const half = hours < 12 ? 'AM' : 'PM'
        return token.short ? half[0] : half
      }
      if (token.type === 'digit') return token.pad
      if (token.type === 'point') return '.'
      return token.text ?? (token.type.length === 1 ? token.type : '')
    })
    .join('')
}

// ── Public ───────────────────────────────────────────────────────────────────

/**
 * @param {number} value
 * @param {string} [code] number format; General when left out
 * @param {boolean} [date1904] the workbook counts days from 1904
 */
export function formatValue(value, code, date1904 = false) {
  if (!code) return formatGeneral(value)
  const { section, signed } = pickSection(sectionsOf(code), value)
  if (!section) return NO_DATE
  if (section.date) return formatDate(section, value + (date1904 ? 1462 : 0))
  const { tokens } = section
  const minus = value < 0 && !signed ? '-' : ''
  if (tokens.some((t) => t.type === 'general')) {
    return (
      minus +
      tokens.map((t) => (t.type === 'general' ? formatGeneral(Math.abs(value)) : (t.text ?? ''))).join('')
    )
  }
  if (tokens.some((t) => t.type === '@')) return formatGeneral(value)
  if (!tokens.some(isDigit))
    return (tokens.length ? minus : '') + tokens.map((t) => t.text ?? t.type).join('')
  return minus + formatNumber(tokens, Math.abs(value))
}

/** Text cells use the fourth section, or the last one if it has "@". */
export function formatText(text, code) {
  if (!code) return text
  const sections = sectionsOf(code)
  const section = sections[3] ?? sections.findLast((s) => s.tokens.some((t) => t.type === '@'))
  return section ? section.tokens.map((t) => (t.type === '@' ? text : (t.text ?? ''))).join('') : text
}
