import { describe, expect, it } from 'vitest'
import {
  calculateEan13CheckDigit,
  validateEan13,
  encodeEan13,
  encodeCode128,
  generateBarcodeSvg,
} from './helpers.js'

describe('EAN-13 helpers', () => {
  it('calculates the correct check digit', () => {
    expect(calculateEan13CheckDigit('400638133393')).toBe('1')
  })

  it('appends the check digit to 12 digits', () => {
    expect(validateEan13('400638133393')).toBe('4006381333931')
  })

  it('accepts a valid 13-digit barcode', () => {
    expect(validateEan13('4006381333931')).toBe('4006381333931')
  })

  it('rejects an invalid check digit', () => {
    expect(() => validateEan13('4006381333932')).toThrow(/Invalid EAN-13 check digit/)
  })

  it('rejects invalid input length', () => {
    expect(() => validateEan13('12345')).toThrow(/12–13 digits/)
  })

  it('generates exactly 95 modules for EAN-13', () => {
    expect(encodeEan13('4006381333931')).toHaveLength(95)
  })
})

describe('Code 128 helpers', () => {
  it('encodes printable ASCII text', () => {
    const encoded = encodeCode128('HELLO')
    expect(encoded).toMatch(/^[1-4]+$/)
    expect(encoded.length).toBeGreaterThan(0)
  })

  it('rejects empty input', () => {
    expect(() => encodeCode128('')).toThrow(/Enter some text/)
  })

  it('rejects unsupported characters', () => {
    expect(() => encodeCode128('\n')).toThrow(/printable ASCII/)
  })
})

describe('SVG generation', () => {
  it('generates a valid SVG for Code 128', () => {
    const svg = generateBarcodeSvg('code128', 'HELLO')

    expect(svg).toContain('<svg')
    expect(svg).toContain('<rect')
    expect(svg).toContain('HELLO')
  })

  it('generates a valid SVG for EAN-13', () => {
    const svg = generateBarcodeSvg('ean13', '4006381333931')

    expect(svg).toContain('<svg')
    expect(svg).toContain('4006381333931')
  })

  it('rejects unsupported barcode types', () => {
    expect(() => generateBarcodeSvg('qr', 'HELLO')).toThrow(/Unsupported barcode type/)
  })
})
