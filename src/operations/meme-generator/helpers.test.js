import { it, expect } from 'vitest'

import { wrap } from './helpers.js'
it('wraps uppercase captions at word boundaries', () => {
  expect(wrap(' a b    cc ', 4, (s) => s.length)).toEqual(['A B', 'CC'])
  expect(wrap(' ', 2, (s) => s.length)).toEqual([])
})
