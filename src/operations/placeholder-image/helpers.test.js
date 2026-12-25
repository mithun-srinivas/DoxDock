import { it, expect } from 'vitest'

import { labelColor, render } from './helpers.js'
it('selects contrasting labels and bounds canvas dimensions', () => {
  expect(labelColor('#ffffff')).toBe('#111827')
  expect(labelColor('#000000')).toBe('#ffffff')
  expect(() => render(null, { width: 0, height: 30 })).toThrow(/Width/)
  expect(() => render(null, { width: 16000, height: 16000 })).toThrow(/large/)
})
