import { expect, it } from 'vitest'
import { readLines, toMarkdown } from './markdown.js'

function item(str, y, x = 0, height = 12, fontName = 'body') {
  return { str, transform: [height, 0, 0, height, x, y], height, width: str.length * 6, fontName }
}
function page(...items) {
  return readLines({ items, styles: { code: { fontFamily: 'monospace' } } })
}

it('uses consistent heading levels and normalizes list markers across pages', () => {
  expect(
    toMarkdown([
      page(item('Title', 100, 0, 24)),
      page(
        item('Tasks', 90, 0, 18),
        item('•', 70),
        item('Read', 70, 30),
        item('▪ Write', 55),
        item('2) Send', 35),
      ),
    ]),
  ).toEqual(['# Title', '## Tasks\n\n- Read\n- Write\n2. Send'])
})

it('rejoins glyphs, wraps prose and escapes literal Markdown', () => {
  expect(
    toMarkdown([
      page(item('Hel', 80), item('lo', 80, 18), item('there', 80, 34), item('[user]', 65), item('Next', 30)),
    ]),
  ).toEqual(['Hello there \\[user\\]\n\nNext'])
})

it('requires repeated column alignment and escapes pipe characters', () => {
  const data = page(
    item('Name', 100),
    item('A|B', 83),
    item('Price', 100, 100),
    item('42', 83, 100),
    item('After', 66),
    item('table', 66, 180),
  )
  expect(toMarkdown([data])[0]).toBe('| Name | Price |\n| --- | --- |\n| A\\|B | 42 |\n\nAfter table')
})

it('keeps monospace blocks separate and handles literal backticks', () => {
  const data = page(item('Use', 80), item('x', 80, 24, 12, 'code'), item('print("```")', 50, 0, 12, 'code'))
  expect(toMarkdown([data, []])).toEqual(['Use `x`\n\n````\nprint("```")\n````', ''])
})

it('preserves relative indentation in monospace blocks', () => {
  const code = page(item('if ready:', 80, 10, 12, 'code'), item('run()', 65, 34, 12, 'code'))
  expect(toMarkdown([code])).toEqual(['```\nif ready:\n    run()\n```'])
})
