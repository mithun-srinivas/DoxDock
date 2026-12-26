export const WORDS_PER_MINUTE = 200

/**
 * Count words, characters, lines, and optional page count for a string.
 */
export function countStats(text, pageCount = null) {
  const value = typeof text === 'string' ? text : ''
  const trimmed = value.trim()
  const words = trimmed ? trimmed.split(/\s+/).length : 0
  const characters = value.length
  const charactersNoSpaces = value.replace(/\s/g, '').length
  const lines = value.length === 0 ? 0 : value.split(/\r\n|\r|\n/).length
  const pages = typeof pageCount === 'number' ? pageCount : null

  return {
    words,
    characters,
    charactersNoSpaces,
    lines,
    pages,
    readingTime: formatReadingTime(words),
  }
}

/**
 * Estimate reading time at ~200 words per minute.
 */
export function formatReadingTime(words, wpm = WORDS_PER_MINUTE) {
  if (!words || words <= 0) return '0 min'
  const minutes = words / wpm
  if (minutes < 1) return '< 1 min'
  return `${Math.ceil(minutes)} min`
}
