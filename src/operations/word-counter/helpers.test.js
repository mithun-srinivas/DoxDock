import { describe, expect, it } from 'vitest'
import { countStats, formatReadingTime } from './helpers.js'

describe('word counter helpers', () => {
  it('returns zeroed stats for empty or non-string input', () => {
    expect(countStats('')).toEqual({
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      lines: 0,
      pages: null,
      readingTime: '0 min',
    })
    expect(countStats(null)).toEqual({
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      lines: 0,
      pages: null,
      readingTime: '0 min',
    })
  })

  it('counts words, characters, and lines accurately', () => {
    const sample = 'Hello world\nThis is   DoxDock.'
    expect(countStats(sample)).toEqual({
      words: 5,
      characters: 30,
      charactersNoSpaces: 24,
      lines: 2,
      pages: null,
      readingTime: '< 1 min',
    })
  })

  it('handles Windows CRLF line endings and whitespace-only text', () => {
    expect(countStats('one\r\ntwo\r\nthree').lines).toBe(3)
    expect(countStats('   \n  \t ').words).toBe(0)
    expect(countStats('   \n  \t ').lines).toBe(2)
  })

  it('preserves explicit page count when provided', () => {
    const stats = countStats('Page one text', 4)
    expect(stats.pages).toBe(4)
    expect(stats.words).toBe(3)
  })

  it('formats reading time at ~200 wpm', () => {
    expect(formatReadingTime(0)).toBe('0 min')
    expect(formatReadingTime(50)).toBe('< 1 min')
    expect(formatReadingTime(200)).toBe('1 min')
    expect(formatReadingTime(201)).toBe('2 min')
    expect(formatReadingTime(1000)).toBe('5 min')
  })
})
