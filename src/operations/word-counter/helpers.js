// Pure counting logic: no React, no network, easy to test.

export const WORDS_PER_MINUTE = 200

export function countText(text = '') {
  // Windows and old Mac line endings become a plain "\n".
  const clean = text.replace(/\r\n?/g, '\n')

  // A word is a run of non-space characters containing a letter or a number,
  // so a lone "-" or emoji is not a word.
  const words = clean.split(/\s+/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length

  // Array.from counts an emoji such as 👋 once ("👋".length would say 2).
  const characters = Array.from(clean).length
  const charactersNoSpaces = Array.from(clean.replace(/\s/g, '')).length

  // Blank lines count; a final Enter does not start an extra line.
  const lines = clean ? clean.replace(/\n$/, '').split('\n').length : 0

  const readingMinutes = Math.ceil(words / WORDS_PER_MINUTE)

  return { words, characters, charactersNoSpaces, lines, readingMinutes }
}
