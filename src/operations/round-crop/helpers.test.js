import { it, expect } from 'vitest'

import { crop } from './helpers.js'
it('uses the short side and clamps rounded corners', () => {
  const image = { width: 300, height: 100 }
  expect(crop(image, { shape: 'circle' })).toEqual({ width: 100, height: 100, radius: 50 })
  expect(crop(image, { shape: 'rounded', radius: 120 })).toEqual({ ...image, radius: 50 })
})
