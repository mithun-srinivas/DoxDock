export function count(pages) {
  let words = 0,
    characters = 0,
    lines = 0
  for (const page of pages) {
    words += page.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu)?.length ?? 0
    characters += Array.from(page).length
    lines += page ? page.split(/\r\n?|\n/).length : 0
  }
  return { words, characters, lines, pages: pages.length, minutes: Math.ceil(words / 200) }
}
