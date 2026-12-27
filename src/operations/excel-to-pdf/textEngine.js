import { PDFName, StandardFonts } from 'pdf-lib'

// Measures, wraps and encodes text for the PDF. Text the standard fonts can encode
// uses Helvetica. Everything else becomes a glyph of a Type 3 font: a small picture
// painted by `painter`, with a ToUnicode entry, so it can still be searched and copied.

const GLYPHS_PER_FONT = 200
const MISSING_WIDTH = 0.6 // em, for the box drawn when no font has the character

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/
// Zero-width characters with nothing to draw. Joiners (200C, 200D) matter, so they stay.
const NOTHING = /[\u00ad\u200b\u200e\u200f\u2060\ufeff]/g

// Scripts written without spaces, and emoji: one glyph each, so that they are reused.
const STANDALONE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u

const graphemes = (text) =>
  typeof Intl !== 'undefined' && Intl.Segmenter
    ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment)
    : [...text]

const utf16Hex = (text) =>
  Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('')

const num = (n) => String(Math.round(n * 1000) / 1000)

export function cleanText(text) {
  let out = text
    .replace(/\r\n?|\u2028|\u2029/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
    .replace(NOTHING, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '')
  if (/[\u0300-\u036f]/.test(out)) out = out.normalize('NFC')
  return out
}

/**
 * @param {import('pdf-lib').PDFDocument} doc
 * @param {ReturnType<import('./glyphs.js').createGlyphPainter>} painter null when unavailable
 */
export async function createTextEngine(doc, painter) {
  const { context } = doc
  const latin = []
  for (const name of [
    StandardFonts.Helvetica,
    StandardFonts.HelveticaBold,
    StandardFonts.HelveticaOblique,
    StandardFonts.HelveticaBoldOblique,
  ]) {
    latin.push(await doc.embedFont(name))
  }
  const encodable = new Set(latin[0].getCharacterSet().map((cp) => String.fromCodePoint(cp)))
  encodable.delete('\n')

  const styleIndex = (style) => (style.bold ? 1 : 0) + (style.italic ? 2 : 0)

  // Sum of single-character widths: the PDF viewer does not apply kerning either.
  const charWidths = latin.map(() => new Map())
  const latinWidth = (text, s) => {
    let width = 0
    for (const ch of text) {
      let w = charWidths[s].get(ch)
      if (w === undefined) charWidths[s].set(ch, (w = latin[s].widthOfTextAtSize(ch, 1)))
      width += w
    }
    return width
  }

  const missing = new Set()
  const drawn = new Map() // style + text -> entry
  const fonts = [] // Type 3 fonts: { name, ref, glyphs }

  const drawnGlyph = (text, style) => {
    const key = styleIndex(style) + text
    let entry = drawn.get(key)
    if (entry) return entry

    let art = painter?.(text, style)
    if (!art || art.missing.length) {
      for (const ch of art ? art.missing : text.trim()) missing.add(ch)
      art = { boxes: graphemes(text) }
      art.advance = art.boxes.length * MISSING_WIDTH
    }
    entry = { text, art, width: art.advance, font: null, code: 0 }
    drawn.set(key, entry)
    return entry
  }

  // A glyph gets its place in a font only when it is shown: wrapping also measures
  // pieces of words that never reach the page.
  const place = (entry) => {
    if (entry.font) return
    let font = fonts.at(-1)
    if (!font || font.glyphs.length >= GLYPHS_PER_FONT) {
      font = { name: `G${fonts.length}`, ref: context.nextRef(), glyphs: [] }
      fonts.push(font)
    }
    font.glyphs.push(entry)
    entry.font = font
    entry.code = font.glyphs.length + 1 // code 1 is the reference glyph, see finish()
  }

  // Split a line into runs that share a font. Words are kept separate so that
  // repeated words (and the ₹ sign) are stored in the PDF only once.
  const runs = (line, style) => {
    if (RTL.test(line)) return [{ glyph: drawnGlyph(line, style) }] // needs bidi over the whole line
    const out = []
    let text = ''
    let plain = true
    const flush = () => {
      if (text) out.push(plain ? { text } : { glyph: drawnGlyph(text, style) })
      text = ''
    }
    for (const cluster of graphemes(line)) {
      if (cluster === ' ' && text && !plain) {
        // Some viewers drop a lone space between two drawn words when copying text,
        // so it becomes part of the word before it.
        text += cluster
        flush()
        continue
      }
      const isPlain = [...cluster].every((ch) => encodable.has(ch))
      if (isPlain !== plain || STANDALONE.test(cluster)) flush()
      plain = isPlain
      text += cluster
    }
    flush()
    return out
  }

  const isPlainLine = (line) => {
    for (const ch of line) if (!encodable.has(ch)) return false
    return true
  }

  /** Width in ems. */
  const width = (line, style) =>
    isPlainLine(line)
      ? latinWidth(line, styleIndex(style))
      : runs(line, style).reduce(
          (sum, r) => sum + (r.glyph?.width ?? latinWidth(r.text, styleIndex(style))),
          0,
        )

  /** Break text into lines no wider than `max` ems. Never drops characters other than spaces at a break. */
  const wrap = (text, style, max) => {
    const lines = []
    for (const paragraph of text.split('\n')) {
      if (width(paragraph, style) <= max) {
        lines.push(paragraph)
        continue
      }
      let line = ''
      let lineWidth = 0
      for (const token of paragraph.split(/( +)/)) {
        if (!token) continue
        const w = width(token, style)
        if (lineWidth + w <= max) {
          line += token
          lineWidth += w
          continue
        }
        if (token[0] === ' ') {
          lines.push(line)
          line = ''
          lineWidth = 0
          continue
        }
        if (line.trim()) lines.push(line.trimEnd())
        line = ''
        lineWidth = 0
        if (w <= max) {
          line = token
          lineWidth = w
          continue
        }
        for (const cluster of graphemes(token)) {
          const next = width(line + cluster, style)
          if (line && next > max) {
            lines.push(line)
            line = cluster
            lineWidth = width(cluster, style)
          } else {
            line += cluster
            lineWidth = next
          }
        }
      }
      if (line || !lines.length) lines.push(line)
    }
    return lines
  }

  /** Content stream operators that show one line. Adds the fonts it needs to `used`. */
  const show = (line, style, size, used) => {
    const s = styleIndex(style)
    let out = ''
    for (const run of isPlainLine(line) ? [{ text: line }] : runs(line, style)) {
      if (run.glyph) {
        place(run.glyph)
        const { font, code } = run.glyph
        used.set(font.name, font.ref)
        out += `/${font.name} ${num(size)} Tf <${code.toString(16).padStart(2, '0')}> Tj `
      } else {
        used.set(`F${s}`, latin[s].ref)
        out += `/F${s} ${num(size)} Tf ${latin[s].encodeText(run.text)} Tj `
      }
    }
    return out
  }

  const imageRef = (art) => {
    const base = { Type: 'XObject', Subtype: 'Image', Width: art.width, Height: art.height }
    if (art.mask) {
      return context.register(
        context.flateStream(art.mask, { ...base, ImageMask: true, BitsPerComponent: 1, Decode: [1, 0] }),
      )
    }
    const alpha = context.register(
      context.flateStream(art.alpha, { ...base, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }),
    )
    return context.register(
      context.flateStream(art.rgb, { ...base, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, SMask: alpha }),
    )
  }

  /** Write the Type 3 fonts. Call once, after all pages are drawn. */
  const finish = () => {
    for (const { ref, glyphs } of fonts) {
      // Some readers estimate the size of a Type 3 font from the width of its "m" to
      // tell where words end. Without this unused glyph they lose spaces when copying.
      const procs = { m: context.register(context.flateStream('600 0 0 0 0 0 d1')) }
      const images = {}
      const names = ['m']
      const widths = [600]
      const unicode = []
      let maxWidth = 1000

      glyphs.forEach(({ text, art }, i) => {
        const advance = Math.round(art.advance * 1000)
        let proc
        if (art.boxes) {
          proc = `${advance} 0 0 -100 ${advance} 800 d1 40 w `
          art.boxes.forEach((ch, b) => {
            if (ch !== ' ') proc += `${b * MISSING_WIDTH * 1000 + 80} 0 440 700 re S `
          })
        } else {
          const [x, y, w, h] = [art.box.x, art.box.y, art.box.width, art.box.height].map((v) => num(v * 1000))
          images[`I${i}`] = imageRef(art)
          const bounds = `${x} ${y} ${num((art.box.x + art.box.width) * 1000)} ${num((art.box.y + art.box.height) * 1000)}`
          proc = `${advance} 0 ${art.mask ? `${bounds} d1` : 'd0'} q ${w} 0 0 ${h} ${x} ${y} cm /I${i} Do Q`
        }
        procs[`g${i}`] = context.register(context.flateStream(proc))
        names.push(`g${i}`)
        widths.push(advance)
        maxWidth = Math.max(maxWidth, advance)
        unicode.push(`<${(i + 2).toString(16).padStart(2, '0')}> <${utf16Hex(text)}>`)
      })

      let cmap =
        '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /DoxDock def /CMapType 2 def ' +
        '1 begincodespacerange <00> <ff> endcodespacerange\n'
      for (let i = 0; i < unicode.length; i += 100) {
        const part = unicode.slice(i, i + 100)
        cmap += `${part.length} beginbfchar\n${part.join('\n')}\nendbfchar\n`
      }
      cmap += 'endcmap CMapName currentdict /CMap defineresource pop end end'

      context.assign(
        ref,
        context.obj({
          Type: 'Font',
          Subtype: 'Type3',
          FontBBox: [-200, -600, maxWidth + 200, 1300],
          FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
          FirstChar: 1,
          LastChar: names.length,
          Widths: widths,
          Encoding: { Type: 'Encoding', Differences: [1, ...names.map((n) => PDFName.of(n))] },
          CharProcs: procs,
          Resources: { XObject: images },
          ToUnicode: context.register(context.flateStream(cmap)),
        }),
      )
    }
  }

  return { width, wrap, show, finish, missing }
}
