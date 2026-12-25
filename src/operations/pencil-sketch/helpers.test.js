import { it, expect } from 'vitest'

import { outline } from './helpers.js'
it('leaves flat areas white and marks edges without changing alpha', () => {
  const data = new Uint8ClampedArray([0, 0, 0, 100, 0, 0, 0, 200, 255, 255, 255, 255])
  outline({ data, width: 3, height: 1 }, 100)
  expect([...data]).toEqual([255, 255, 255, 100, 0, 0, 0, 200, 0, 0, 0, 255])
})
