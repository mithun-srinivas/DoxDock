import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/imageCanvas.js', () => ({
  dimsOf: vi.fn((bitmap) => ({
    width: bitmap.width,
    height: bitmap.height,
  })),
  canvasToBlob: vi.fn(async () => new Blob(['test'], { type: 'image/png' })),
}))

import { canvasToBlob } from '../../lib/imageCanvas.js'
import { drawImageBorder, getImageBorderDimensions, renderImageBorder } from './helpers.js'

describe('getImageBorderDimensions', () => {
  it('calculates dimensions with border and padding', () => {
    expect(getImageBorderDimensions(100, 80, 10, 5)).toEqual({
      width: 130,
      height: 110,
      inset: 15,
    })
  })

  it('supports zero border and padding', () => {
    expect(getImageBorderDimensions(100, 80, 0, 0)).toEqual({
      width: 100,
      height: 80,
      inset: 0,
    })
  })

  it('rejects invalid image dimensions', () => {
    expect(() => getImageBorderDimensions(0, 80, 10, 0)).toThrow('The image has invalid dimensions.')
  })

  it('rejects invalid border width', () => {
    expect(() => getImageBorderDimensions(100, 80, -1, 0)).toThrow(
      'Border width must be between 0 and 200 pixels.',
    )
  })

  it('rejects excessive padding', () => {
    expect(() => getImageBorderDimensions(100, 80, 10, 201)).toThrow(
      'Padding must be between 0 and 200 pixels.',
    )
  })
})

describe('drawImageBorder', () => {
  let context
  let canvas

  beforeEach(() => {
    context = {
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      fillStyle: '',
    }

    canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
    }

    vi.stubGlobal('document', {
      createElement: vi.fn(() => canvas),
    })
  })

  it('creates a canvas and draws the image inside the border', () => {
    const bitmap = { width: 100, height: 80 }

    const result = drawImageBorder(bitmap, {
      borderWidth: 10,
      padding: 5,
      color: '#ff0000',
    })

    expect(result.width).toBe(130)
    expect(result.height).toBe(110)
    expect(context.fillStyle).toBe('#ff0000')
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 130, 110)
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, 15, 15, 100, 80)
  })

  it('rejects an invalid colour', () => {
    expect(() => drawImageBorder({ width: 100, height: 80 }, { color: 'not-a-colour' })).toThrow(
      'Choose a valid border colour.',
    )
  })

  it('rejects a missing image', () => {
    expect(() => drawImageBorder(null)).toThrow('An image is required.')
  })
})

describe('renderImageBorder', () => {
  it('exports the canvas as a PNG blob', async () => {
    const bitmap = { width: 100, height: 80 }

    const blob = await renderImageBorder(bitmap, {
      borderWidth: 10,
      padding: 0,
      color: '#000000',
    })

    expect(blob.type).toBe('image/png')
    expect(canvasToBlob).toHaveBeenCalledWith(expect.any(Object), 'png')
  })
})
