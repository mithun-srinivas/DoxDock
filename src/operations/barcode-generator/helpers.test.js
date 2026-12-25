import { it, expect } from 'vitest'

import { normalize, draw } from './helpers.js'
it('validates EAN checksums and produces Code 128 bars', () => {
  expect(normalize('400638133393', 'EAN13')).toBe('4006381333931')
  expect(normalize('4006381333931', 'EAN13')).toBe('4006381333931')
  expect(() => normalize('4006381333939', 'EAN13')).toThrow(/check digit/)
  expect(() => normalize('bad', 'EAN13')).toThrow(/digits/)
  expect(() => normalize('', 'CODE128')).toThrow()
  const target = {}
  draw(target, 'AZ42', 'CODE128')
  expect(target.encodings[0].data).toMatch(/^110100[01]+1100011101011$/)
})
