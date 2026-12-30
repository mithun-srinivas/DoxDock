import { describe, expect, it, vi } from 'vitest'

// Prevent PDF.js from initializing a browser Worker in Node.js tests.
vi.mock('../../lib/pdfjs.js', () => ({
  loadPdf: vi.fn(),
}))

import { editorPointToPdf, editorBoxToPdf } from './helpers.js'

const cropBox = {
  x: 10,
  y: 20,
  width: 600,
  height: 800,
}

describe('editorPointToPdf', () => {
  const point = { x: 100, y: 200 }

  it('converts coordinates without rotation', () => {
    expect(editorPointToPdf(point, cropBox, 0)).toEqual({
      x: 110,
      y: 620,
    })
  })

  it('converts coordinates for 90 degree rotation', () => {
    expect(editorPointToPdf(point, cropBox, 90)).toEqual({
      x: 210,
      y: 120,
    })
  })

  it('converts coordinates for 180 degree rotation', () => {
    expect(editorPointToPdf(point, cropBox, 180)).toEqual({
      x: 510,
      y: 220,
    })
  })

  it('converts coordinates for 270 degree rotation', () => {
    expect(editorPointToPdf(point, cropBox, 270)).toEqual({
      x: 410,
      y: 720,
    })
  })

  it('handles negative rotation values', () => {
    expect(editorPointToPdf(point, cropBox, -90)).toEqual(
      editorPointToPdf(point, cropBox, 270),
    )
  })

  it('handles rotation values greater than 360 degrees', () => {
    expect(editorPointToPdf(point, cropBox, 450)).toEqual(
      editorPointToPdf(point, cropBox, 90),
    )
  })
})

describe('editorBoxToPdf', () => {
  const annotation = {
    x: 100,
    y: 200,
    w: 50,
    h: 40,
  }

  it('converts annotation box without rotation', () => {
    expect(editorBoxToPdf(annotation, cropBox, 0)).toEqual({
      x: 110,
      y: 580,
      width: 50,
      height: 40,
    })
  })

  it('converts annotation box for 90 degree rotation', () => {
    expect(editorBoxToPdf(annotation, cropBox, 90)).toEqual({
      x: 210,
      y: 120,
      width: 40,
      height: 50,
    })
  })

  it('converts annotation box for 180 degree rotation', () => {
    expect(editorBoxToPdf(annotation, cropBox, 180)).toEqual({
      x: 460,
      y: 220,
      width: 50,
      height: 40,
    })
  })

  it('converts annotation box for 270 degree rotation', () => {
    expect(editorBoxToPdf(annotation, cropBox, 270)).toEqual({
      x: 370,
      y: 670,
      width: 40,
      height: 50,
    })
  })
})