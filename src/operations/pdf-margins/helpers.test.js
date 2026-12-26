import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { MM_TO_PT, IN_TO_PT, toPoints, resolveMargins, addPdfMargins } from './helpers.js'

async function makeSamplePdf(sizes = [[200, 300], [400, 500]]) {
  const doc = await PDFDocument.create()
  for (const [w, h] of sizes) {
    doc.addPage([w, h])
  }
  const bytes = await doc.save()
  return { arrayBuffer: async () => bytes }
}

describe('toPoints', () => {
  it('converts mm and inches to PDF points', () => {
    expect(toPoints(25.4, 'mm')).toBeCloseTo(72, 4)
    expect(toPoints(1, 'in')).toBeCloseTo(IN_TO_PT, 4)
    expect(toPoints(0, 'mm')).toBe(0)
  })

  it('rejects negative values, NaN, and unknown units', () => {
    expect(() => toPoints(-5, 'mm')).toThrow()
    expect(() => toPoints('abc', 'mm')).toThrow()
    expect(() => toPoints(10, 'cm')).toThrow()
  })
})

describe('resolveMargins', () => {
  it('returns uniform margins on all four sides', () => {
    const m = resolveMargins({ mode: 'uniform', unit: 'in', uniform: 0.5 })
    expect(m).toEqual({ top: 36, right: 36, bottom: 36, left: 36 })
  })

  it('returns per-side margins in mm', () => {
    const m = resolveMargins({
      mode: 'per-side',
      unit: 'mm',
      top: 10,
      right: 20,
      bottom: 30,
      left: 40,
    })
    expect(m.top).toBeCloseTo(10 * MM_TO_PT, 4)
    expect(m.right).toBeCloseTo(20 * MM_TO_PT, 4)
    expect(m.bottom).toBeCloseTo(30 * MM_TO_PT, 4)
    expect(m.left).toBeCloseTo(40 * MM_TO_PT, 4)
  })
})

describe('addPdfMargins', () => {
  it('expands every page by uniform margins in inches', async () => {
    const file = await makeSamplePdf([[200, 300], [400, 500]])
    const blob = await addPdfMargins(file, { mode: 'uniform', unit: 'in', uniform: 1 })
    const out = await PDFDocument.load(await blob.arrayBuffer())
    const sizes = out.getPages().map((p) => {
      const { width, height } = p.getSize()
      return [Math.round(width), Math.round(height)]
    })
    expect(sizes).toEqual([
      [200 + 144, 300 + 144],
      [400 + 144, 500 + 144],
    ])
  })

  it('expands pages by per-side margins in mm', async () => {
    const file = await makeSamplePdf([[200, 300]])
    const blob = await addPdfMargins(file, {
      mode: 'per-side',
      unit: 'mm',
      top: 25.4,
      right: 0,
      bottom: 25.4,
      left: 50.8,
    })
    const out = await PDFDocument.load(await blob.arrayBuffer())
    const { width, height } = out.getPages()[0].getSize()
    expect(width).toBeCloseTo(200 + 144, 1)
    expect(height).toBeCloseTo(300 + 144, 1)
  })

  it('throws a clear error on invalid PDF input', async () => {
    const badFile = { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }
    await expect(addPdfMargins(badFile)).rejects.toThrow(/Could not read this PDF/)
  })
})
