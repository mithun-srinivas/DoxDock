import { it, expect } from 'vitest'

import { placement, presets } from './helpers.js'
it('centres fit and fill without stretching', () => {
  const image = { width: 100, height: 50 }
  expect(Object.keys(presets).length).toBeGreaterThanOrEqual(8)
  expect(placement(image, [100, 100], 'fill')).toEqual([-50, 0, 200, 100])
  expect(placement(image, [100, 100], 'fit')).toEqual([0, 25, 100, 50])
})
