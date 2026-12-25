import { it, expect } from 'vitest'

import { count } from './helpers.js'
it('handles Unicode, CRLF, empty pages and reading time', () => {
  expect(count(['Hi!\r\n😀', 'café'])).toEqual({ words: 2, lines: 3, characters: 10, pages: 2, minutes: 1 })
  expect(count(['', ''])).toMatchObject({ pages: 2, minutes: 0, lines: 0 })
  expect(count(['hello '.repeat(201)]).minutes).toBe(2)
})
