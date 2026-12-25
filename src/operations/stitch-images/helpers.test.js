import { it, expect } from 'vitest'

import { strip } from './helpers.js'
it('lays out ordered images with gaps only between them', () => {
  const images = [
    { width: 10, height: 20 },
    { width: 40, height: 30 },
  ]
  expect(strip(images, true, 2)).toEqual({ width: 40, height: 52, offsets: [0, 22] })
  expect(strip(images.reverse(), false, 5)).toEqual({ width: 55, height: 30, offsets: [0, 45] })
  expect(() => strip([], true, 0)).toThrow()
})
