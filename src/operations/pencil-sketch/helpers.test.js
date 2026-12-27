import { describe, expect, it } from 'vitest'
import {
  applyPencilSketch,
  generatePencilSketch,
  toLuminance,
  validateSketchInput,
  MAX_DIMENSION,
} from './helpers.js'

function makeImage(width, height, fillFn) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = fillFn(x, y)
      const idx = (y * width + x) * 4
      data[idx] = r
      data[idx + 1] = g
      data[idx + 2] = b
      data[idx + 3] = a
    }
  }
  return data
}

describe('pencil-sketch helpers', () => {
  it('converts RGB pixels into ITU-R BT.601 grayscale luminance', () => {
    const data = new Uint8ClampedArray([
      255, 0, 0, 255, // pure red
      0, 255, 0, 255, // pure green
      0, 0, 255, 255, // pure blue
      255, 255, 255, 128, // white
    ])
    const lum = toLuminance(data, 2, 2)
    expect(lum[0]).toBeCloseTo(0.299 * 255, 2)
    expect(lum[1]).toBeCloseTo(0.587 * 255, 2)
    expect(lum[2]).toBeCloseTo(0.114 * 255, 2)
    expect(lum[3]).toBeCloseTo(255, 2)
  })

  it('produces a clean white background on uniform images', () => {
    const input = makeImage(6, 5, () => [120, 80, 200, 255])
    const out = applyPencilSketch(input, 6, 5, { threshold: 10, intensity: 1 })
    for (let i = 0; i < out.length; i += 4) {
      expect(out[i]).toBe(255)
      expect(out[i + 1]).toBe(255)
      expect(out[i + 2]).toBe(255)
      expect(out[i + 3]).toBe(255)
    }
  })

  it('detects vertical edges accurately', () => {
    // Left half black (0), right half white (255) in a 6x5 image
    const input = makeImage(6, 5, (x) => (x < 3 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
    const out = applyPencilSketch(input, 6, 5, { threshold: 20, intensity: 1 })

    // Far left (x=0) and far right (x=5) have no gradient -> 255
    expect(out[(2 * 6 + 0) * 4]).toBe(255)
    expect(out[(2 * 6 + 5) * 4]).toBe(255)

    // Edge boundary at x=2 and x=3 should be dark (0)
    expect(out[(2 * 6 + 2) * 4]).toBe(0)
    expect(out[(2 * 6 + 3) * 4]).toBe(0)
  })

  it('detects horizontal edges accurately', () => {
    // Top half black (0), bottom half white (255) in a 5x6 image
    const input = makeImage(5, 6, (_x, y) => (y < 3 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
    const out = applyPencilSketch(input, 5, 6, { threshold: 20, intensity: 1 })

    // Top row (y=0) and bottom row (y=5) have no gradient -> 255
    expect(out[(0 * 5 + 2) * 4]).toBe(255)
    expect(out[(5 * 5 + 2) * 4]).toBe(255)

    // Edge boundary at y=2 and y=3 should be dark (0)
    expect(out[(2 * 5 + 2) * 4]).toBe(0)
    expect(out[(3 * 5 + 2) * 4]).toBe(0)
  })

  it('detects diagonal edges using combined gx and gy magnitude', () => {
    // Diagonal step: x + y >= 5 is white, else black
    const input = makeImage(6, 6, (x, y) => (x + y >= 5 ? [255, 255, 255, 255] : [0, 0, 0, 255]))
    const out = applyPencilSketch(input, 6, 6, { threshold: 20, intensity: 1 })

    // Corner (0,0) is uniform -> white (255)
    expect(out[0]).toBe(255)
    // Diagonal pixel (2,3) sits directly on the step -> dark edge
    expect(out[(3 * 6 + 2) * 4]).toBeLessThan(50)
  })

  it('handles non-square dimensions and boundary pixels without artifacts', () => {
    const input = makeImage(7, 4, (x, y) => [x * 30, y * 50, 100, 255])
    const out = applyPencilSketch(input, 7, 4, { threshold: 0, intensity: 1 })
    expect(out.length).toBe(7 * 4 * 4)
    for (let i = 0; i < out.length; i += 1) {
      expect(Number.isFinite(out[i])).toBe(true)
      expect(out[i]).toBeGreaterThanOrEqual(0)
      expect(out[i]).toBeLessThanOrEqual(255)
    }
  })

  it('preserves alpha transparency across all pixels', () => {
    const input = makeImage(4, 4, (x, y) => {
      const alpha = (y * 4 + x) * 16
      return x < 2 ? [0, 0, 0, alpha] : [200, 200, 200, alpha]
    })
    const out = applyPencilSketch(input, 4, 4, { threshold: 10, intensity: 1 })
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const idx = (y * 4 + x) * 4
        expect(out[idx + 3]).toBe(input[idx + 3])
      }
    }
  })

  it('suppresses weak edges when threshold increases', () => {
    // Subtle step of 10 luminance units
    const input = makeImage(5, 5, (x) => (x < 2 ? [100, 100, 100, 255] : [110, 110, 110, 255]))
    const lowThresh = applyPencilSketch(input, 5, 5, { threshold: 0, intensity: 1 })
    const highThresh = applyPencilSketch(input, 5, 5, { threshold: 100, intensity: 1 })

    // Edge at x=2 has magnitude = 4 * 10 = 40
    expect(lowThresh[(2 * 5 + 2) * 4]).toBeLessThan(255)
    expect(highThresh[(2 * 5 + 2) * 4]).toBe(255)
  })

  it('darkens edges as intensity increases', () => {
    // Moderate step of 15 luminance units -> magnitude = 60 at boundary
    const input = makeImage(5, 5, (x) => (x < 2 ? [100, 100, 100, 255] : [115, 115, 115, 255]))
    const soft = applyPencilSketch(input, 5, 5, { threshold: 10, intensity: 0.5 })
    const strong = applyPencilSketch(input, 5, 5, { threshold: 10, intensity: 2.5 })

    const idx = (2 * 5 + 2) * 4
    expect(strong[idx]).toBeLessThan(soft[idx])
  })

  it('does not mutate the original input pixel array', () => {
    const input = makeImage(4, 4, (x, y) => [x * 50, y * 40, (x + y) * 20, 200])
    const snapshot = new Uint8ClampedArray(input)
    const out = applyPencilSketch(input, 4, 4)
    expect(out).not.toBe(input)
    expect(input).toEqual(snapshot)
  })

  it('handles very small images (1x1, 2x2, 1x4, 4x1)', () => {
    const oneByOne = new Uint8ClampedArray([50, 100, 150, 180])
    const out1 = applyPencilSketch(oneByOne, 1, 1)
    expect(Array.from(out1)).toEqual([255, 255, 255, 180])

    const twoByTwo = makeImage(2, 2, (x) => (x === 0 ? [0, 0, 0, 255] : [255, 255, 255, 255]))
    const out2 = applyPencilSketch(twoByTwo, 2, 2, { threshold: 10, intensity: 1 })
    expect(out2.length).toBe(16)
    expect(out2[0]).toBeLessThan(255)

    const row = makeImage(4, 1, (x) => [x * 80, x * 80, x * 80, 255])
    expect(applyPencilSketch(row, 4, 1).length).toBe(16)

    const col = makeImage(1, 4, (_x, y) => [y * 80, y * 80, y * 80, 255])
    expect(applyPencilSketch(col, 1, 4).length).toBe(16)
  })

  it('rejects invalid dimensions, array lengths, and parameters', () => {
    const valid = new Uint8ClampedArray(4 * 4 * 4)

    expect(() => validateSketchInput(null, 4, 4)).toThrow()
    expect(() => validateSketchInput(valid, 0, 4)).toThrow()
    expect(() => validateSketchInput(valid, 4, -1)).toThrow()
    expect(() => validateSketchInput(valid, 2.5, 4)).toThrow()
    expect(() => validateSketchInput(valid, MAX_DIMENSION + 1, 1)).toThrow()
    expect(() => validateSketchInput(new Uint8ClampedArray(10), 4, 4)).toThrow()

    expect(() => applyPencilSketch(valid, 4, 4, { threshold: -1 })).toThrow()
    expect(() => applyPencilSketch(valid, 4, 4, { threshold: 256 })).toThrow()
    expect(() => applyPencilSketch(valid, 4, 4, { threshold: Number.NaN })).toThrow()

    expect(() => applyPencilSketch(valid, 4, 4, { intensity: 0 })).toThrow()
    expect(() => applyPencilSketch(valid, 4, 4, { intensity: 5 })).toThrow()
    expect(() => applyPencilSketch(valid, 4, 4, { intensity: Number.POSITIVE_INFINITY })).toThrow()
  })

  it('rejects missing or non-image files in generatePencilSketch', async () => {
    await expect(generatePencilSketch(null)).rejects.toThrow(/select an image/i)
    const pdfFile = new File(['%PDF-1.4'], 'doc.pdf', { type: 'application/pdf' })
    await expect(generatePencilSketch(pdfFile)).rejects.toThrow(/unsupported file type/i)
  })
})
