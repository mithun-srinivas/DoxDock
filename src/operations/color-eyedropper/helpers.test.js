import { it, expect } from 'vitest'

import { point, colors } from './helpers.js'
it('clamps coordinates and converts primary and grey values', () => {
  expect(point(12.2, -1, 10, 10)).toEqual([9, 0])
  expect(colors([0, 255, 0])).toEqual(['#00FF00', 'rgb(0, 255, 0)', 'hsl(120, 100%, 50%)'])
  expect(colors([128, 128, 128])[2]).toBe('hsl(0, 0%, 50%)')
})
