import { describe, expect, it } from 'vitest'
import { applyDuotone, hexToRgb } from './helpers.js'

describe('hexToRgb', () => {
  it('reads all three channels including leading zeros and mixed-case digits', () => {
    expect(hexToRgb('#0aB7Ff')).toEqual([10, 183, 255])
  })

  it.each(['invalid', '#123', '#12345g', '#11223344', null])('rejects %s', (value) => {
    expect(() => hexToRgb(value)).toThrow('#RRGGBB')
  })
})

describe('applyDuotone', () => {
  it('maps black and white to the exact shadow and highlight colours', () => {
    const pixels = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255])
    expect([...applyDuotone(pixels, '#123456', '#abcdef')]).toEqual([18, 52, 86, 255, 171, 205, 239, 255])
  })

  it('interpolates rising, falling and constant channels at a midtone', () => {
    const pixels = new Uint8ClampedArray([128, 128, 128, 93])
    expect([...applyDuotone(pixels, '#ff0040', '#00ff40')]).toEqual([127, 128, 64, 93])
  })

  it('weights red, green and blue by BT.601 luminance', () => {
    const pixels = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255])
    expect([...applyDuotone(pixels, '#000000', '#ffffff')]).toEqual([
      76, 76, 76, 255, 150, 150, 150, 255, 29, 29, 29, 255,
    ])
  })

  it('preserves every alpha value and leaves the source untouched for subsequent previews', () => {
    const pixels = new Uint8ClampedArray([1, 2, 3, 0, 4, 5, 6, 128, 7, 8, 9, 255])
    const original = pixels.slice()
    const output = applyDuotone(pixels, '#112233', '#112233')
    expect([...output]).toEqual([17, 34, 51, 0, 17, 34, 51, 128, 17, 34, 51, 255])
    expect(pixels).toEqual(original)
  })
})
