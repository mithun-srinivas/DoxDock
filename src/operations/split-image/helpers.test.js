import { describe, expect, it } from 'vitest'
import { gridCountError, splitImage } from './helpers.js'

describe('gridCountError', () => {
  it('accepts whole numbers from 1 to 20, typed or numeric', () => {
    for (const value of [1, 2, 20, '1', '3', '20']) {
      expect(gridCountError('Rows', value), String(value)).toBeNull()
    }
  })

  it('rejects fractions, out-of-range counts and blank fields', () => {
    for (const value of [2.5, '2.5', '1.9', 0, -1, 21, '', undefined, 'abc']) {
      expect(gridCountError('Rows', value), String(value)).toBe(
        'Rows must be a whole number between 1 and 20.',
      )
    }
  })
})

describe('splitImage', () => {
  it('refuses a fractional grid instead of rounding it down', async () => {
    const file = new Blob(['not decoded'])
    await expect(splitImage(file, { rows: 2.5, columns: 2 })).rejects.toThrow('Rows must be a whole number')
    await expect(splitImage(file, { rows: 2, columns: 2.5 })).rejects.toThrow(
      'Columns must be a whole number',
    )
  })
})
