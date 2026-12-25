import { it, expect } from 'vitest'

import { frameSize } from './helpers.js'
it('includes border and padding on both sides', () => {
  const image = { width: 100, height: 50 }
  expect(frameSize(image, { border: 4, padding: 6 })).toEqual({ width: 120, height: 70, inset: 10 })
  expect(() => frameSize(image, { border: -1, padding: 0 })).toThrow()
})
