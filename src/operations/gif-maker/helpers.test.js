import { describe, expect, it } from 'vitest'
import { getGifOutputDimensions, validateGifOptions } from './helpers.js'

describe('GIF maker helpers', () => {
  describe('validateGifOptions', () => {
    it('requires at least two images', () => {
      expect(() => validateGifOptions([], { delay: 100 })).toThrow('Add at least two images')
      expect(() => validateGifOptions([{}], { delay: 100 })).toThrow('Add at least two images')
    })

    it('limits the number of images to twenty', () => {
      const files = Array.from({ length: 21 }, () => ({}))

      expect(() => validateGifOptions(files, { delay: 100 })).toThrow('up to 20 images')
    })

    it('accepts valid frame delays', () => {
      const files = [{}, {}]

      expect(validateGifOptions(files, { delay: 50 }).delay).toBe(50)
      expect(validateGifOptions(files, { delay: 100 }).delay).toBe(100)
      expect(validateGifOptions(files, { delay: 2000 }).delay).toBe(2000)
    })

    it.each([49, 51, 2001, 0, -10, 'fast', NaN])('rejects an invalid frame delay: %s', (delay) => {
      expect(() => validateGifOptions([{}, {}], { delay })).toThrow(
        'Frame delay must be between 50 and 2000 ms',
      )
    })

    it('defaults to a 100 ms delay and continuous looping', () => {
      expect(validateGifOptions([{}, {}])).toEqual({
        delay: 100,
        looped: true,
      })
    })

    it('supports playing once without looping', () => {
      expect(
        validateGifOptions([{}, {}], {
          delay: 100,
          looped: false,
        }),
      ).toEqual({
        delay: 100,
        looped: false,
      })
    })
  })

  describe('getGifOutputDimensions', () => {
    it('preserves dimensions when the longest side is within the limit', () => {
      expect(getGifOutputDimensions(640, 480)).toEqual({
        width: 640,
        height: 480,
      })
    })

    it('scales large landscape images to a maximum side of 800 pixels', () => {
      expect(getGifOutputDimensions(1920, 1080)).toEqual({
        width: 800,
        height: 450,
      })
    })

    it('scales large portrait images while preserving their aspect ratio', () => {
      expect(getGifOutputDimensions(1200, 1600)).toEqual({
        width: 600,
        height: 800,
      })
    })

    it.each([
      [0, 100],
      [100, 0],
      [-10, 100],
      [100, -10],
      [NaN, 100],
      [100, Infinity],
    ])('rejects invalid dimensions: %s × %s', (width, height) => {
      expect(() => getGifOutputDimensions(width, height)).toThrow(
        'The selected image has invalid dimensions.',
      )
    })
  })
})
