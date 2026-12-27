// Draws text that the standard PDF fonts cannot encode (₹, Hindi, …) using the
// fonts installed on the device. Works in a worker through OffscreenCanvas. The
// browser does the shaping, so conjuncts and matras come out right.

const PX = 64 // pixels per em: about 500 dpi at the default 9 pt
const PAD = 8
const FAMILY =
  'Arial, Helvetica, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", Mangal, sans-serif'

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/
// Joiners and variation selectors have no picture of their own.
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{White_Space}]/u

/** Pack an alpha channel into a 1-bit mask, most significant bit first, 1 = paint. */
export function packMask(alpha, width, height) {
  const stride = Math.ceil(width / 8)
  const out = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x] >= 128) out[y * stride + (x >> 3)] |= 0x80 >> (x & 7)
    }
  }
  return out
}

/** @returns {null | ((text:string, style:{bold?:boolean, italic?:boolean}) => object)} */
export function createGlyphPainter() {
  if (typeof OffscreenCanvas === 'undefined') return null
  const canvas = new OffscreenCanvas(PX * 4, PX * 3)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null

  const paint = (text, { bold, italic }) => {
    const prepare = () => {
      ctx.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${PX}px ${FAMILY}`
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = 'left'
      ctx.direction = RTL.test(text) ? 'rtl' : 'ltr'
      ctx.fillStyle = '#000'
    }
    prepare()
    const m = ctx.measureText(text)
    const left = Math.ceil(m.actualBoundingBoxLeft) + PAD
    const top = Math.ceil(m.actualBoundingBoxAscent) + PAD
    const width = left + Math.ceil(m.actualBoundingBoxRight) + PAD
    const height = top + Math.ceil(m.actualBoundingBoxDescent) + PAD
    if (canvas.width < width || canvas.height < height) {
      canvas.width = Math.max(canvas.width, width)
      canvas.height = Math.max(canvas.height, height)
      prepare() // resizing clears the context
    }
    ctx.clearRect(0, 0, width, height)
    ctx.fillText(text, left, top)

    const { data } = ctx.getImageData(0, 0, width, height)
    const alpha = new Uint8Array(width * height)
    let ink = false
    let colored = false
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = data[i * 4 + 3]
      if (alpha[i] < 128) continue
      ink = true
      if (data[i * 4] > 32 || data[i * 4 + 1] > 32 || data[i * 4 + 2] > 32) colored = true
    }
    return { advance: m.width, left, top, width, height, alpha, data, ink, colored }
  }

  // A character no font has is drawn as the same placeholder box as a code point
  // that is never assigned, so compare against that.
  const signature = (g) => `${g.width}x${g.height}:${packMask(g.alpha, g.width, g.height).join()}`
  const placeholders = new Set(['\u{10fffe}', '\u0378'].map((ch) => signature(paint(ch, {}))))
  const known = new Map()
  const hasGlyph = (ch) => {
    if (INVISIBLE.test(ch)) return true
    if (!known.has(ch)) {
      const g = paint(ch, {})
      known.set(ch, g.ink && !placeholders.has(signature(g)))
    }
    return known.get(ch)
  }

  return (text, style) => {
    const missing = [...text].filter((ch) => !hasGlyph(ch))
    if (missing.length) return { missing }

    const g = paint(text, style)
    const glyph = {
      missing,
      advance: g.advance / PX,
      // Position of the picture relative to the pen, in ems, y upwards.
      box: {
        x: -g.left / PX,
        y: (g.top - g.height) / PX,
        width: g.width / PX,
        height: g.height / PX,
      },
      width: g.width,
      height: g.height,
    }
    if (!g.colored) return { ...glyph, mask: packMask(g.alpha, g.width, g.height) }

    const rgb = new Uint8Array(g.alpha.length * 3) // emoji and other colour fonts
    for (let i = 0; i < g.alpha.length; i++) rgb.set(g.data.subarray(i * 4, i * 4 + 3), i * 3)
    return { ...glyph, rgb, alpha: g.alpha }
  }
}
