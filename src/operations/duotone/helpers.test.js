import { it, expect } from 'vitest'

import { duotone } from './helpers.js'
it('maps both endpoints and interpolates while preserving alpha', () => {
  const data = new Uint8ClampedArray([0, 0, 0, 0, 128, 128, 128, 123, 255, 255, 255, 255])
  duotone(data, '#ff0000', '#0000ff')
  expect([...data]).toEqual([255, 0, 0, 0, 127, 0, 128, 123, 0, 0, 255, 255])
})
