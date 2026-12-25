import { it, expect } from 'vitest'

import { pageLayout } from './helpers.js'
it('rounds fractional page dimensions and guards oversize strips', () => {
  expect(
    pageLayout(
      [
        { width: 11.3, height: 20.5 },
        { width: 9, height: 11 },
      ],
      1,
    ),
  ).toEqual({ width: 12, height: 33, offsets: [0, 22] })
  expect(() => pageLayout([{ width: 100, height: 40000 }], 0)).toThrow(/large/)
})
