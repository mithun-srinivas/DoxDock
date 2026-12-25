import { it, expect } from 'vitest'

import { ascii } from './helpers.js'
it('maps luminance and inverts without dropping spaces', () => {
  const data = [0, 0, 0, 255, 255, 255, 255, 255]
  expect(ascii(data, 1, false)).toBe('@\n ')
  expect(ascii(data, 2, true)).toBe(' @')
})
