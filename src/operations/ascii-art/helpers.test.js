import { describe, expect, it } from 'vitest'
import { imagePixelsToAscii } from './helpers.js'

describe('ASCII Art helpers', () => {
  it('converts pixel data to ascii text', () => {
    const data = new Uint8ClampedArray([
      255, 255, 255, 255,  // white
      0, 0, 0, 255,        // black
    ])
    const text = imagePixelsToAscii(data, 2, 1)
    expect(typeof text).toBe('string')
    expect(text).toContain('\n')
  })

  it('respects invert option', () => {
    const data = new Uint8ClampedArray([0, 0, 0, 255])
    const normal = imagePixelsToAscii(data, 1, 1, { invert: false })
    const inverted = imagePixelsToAscii(data, 1, 1, { invert: true })
    expect(normal).not.toBe(inverted)
  })
})
