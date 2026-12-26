import { describe, it, expect } from 'vitest'
import { countText } from './helpers.js'

describe('countText', () => {
  it('returns zeros for empty text', () => {
    expect(countText('')).toEqual({
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      lines: 0,
      readingMinutes: 0,
    })
  })

  it('counts words, characters and lines', () => {
    expect(countText('Hello   world 👋\n\nBye')).toEqual({
      words: 3,
      characters: 20,
      charactersNoSpaces: 14,
      lines: 3,
      readingMinutes: 1,
    })
  })

  it('treats Windows line endings as one character', () => {
    expect(countText('a\r\nb')).toMatchObject({ characters: 3, lines: 2 })
  })

  it('ignores a final newline when counting lines', () => {
    expect(countText('a\n').lines).toBe(1)
  })

  it('counts Hindi words and skips lone punctuation', () => {
    expect(countText('नमस्ते दुनिया - !').words).toBe(2)
  })

  it('rounds reading time up', () => {
    expect(countText('word '.repeat(200)).readingMinutes).toBe(1)
    expect(countText('word '.repeat(201)).readingMinutes).toBe(2)
  })
})
