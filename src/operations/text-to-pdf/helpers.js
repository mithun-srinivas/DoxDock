import { jsPDF } from 'jspdf'

const FONTS = { mono: 'courier', serif: 'times' }

// The built-in PDF fonts only cover the Windows-1252 character set.
const UNSUPPORTED = /[^\n\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu

export function normalizeText(text) {
  const clean = String(text)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
  const bad = [...new Set(clean.match(UNSUPPORTED))]
  if (bad.length) {
    throw new Error(`These characters are not supported yet: ${bad.slice(0, 5).join(' ')}`)
  }
  return clean
}

/** Wraps one line at spaces, keeping indentation. Very long words are split. */
export function wrapLine(line, maxWidth, measure) {
  const out = []
  let rest = line
  while (measure(rest) > maxWidth) {
    let end = 1
    while (end < rest.length && measure(rest.slice(0, end + 1)) <= maxWidth) end++
    const space = rest.lastIndexOf(' ', end)
    if (space > 0 && rest.slice(0, space).trim()) {
      out.push(rest.slice(0, space))
      rest = rest.slice(space + 1)
    } else {
      out.push(rest.slice(0, end))
      rest = rest.slice(end)
    }
  }
  out.push(rest)
  return out
}

export function textToPdf(text, { size = 'a4', margin = 20, fontSize = 11, font = 'mono' } = {}) {
  const clean = normalizeText(text)
  if (!clean.trim()) throw new Error('There is no text to convert.')

  const marginMm = Number(margin)
  const points = Number(fontSize)
  if (!(marginMm >= 0 && marginMm <= 50)) throw new Error('Margin must be from 0 to 50 mm.')
  if (!(points >= 6 && points <= 36)) throw new Error('Font size must be from 6 to 36 pt.')

  const doc = new jsPDF({ unit: 'mm', format: size })
  doc.setFont(FONTS[font] || FONTS.mono, 'normal')
  doc.setFontSize(points)

  const width = doc.internal.pageSize.getWidth() - marginMm * 2
  const height = doc.internal.pageSize.getHeight() - marginMm * 2
  const lineHeight = (points * 25.4 * 1.3) / 72
  const perPage = Math.max(1, Math.floor(height / lineHeight))
  const measure = (s) => doc.getTextWidth(s)
  const lines = clean.split('\n').flatMap((line) => wrapLine(line, width, measure))

  lines.forEach((line, i) => {
    if (i > 0 && i % perPage === 0) doc.addPage()
    if (line) doc.text(line, marginMm, marginMm + (i % perPage) * lineHeight, { baseline: 'top' })
  })

  return doc.output('blob')
}
