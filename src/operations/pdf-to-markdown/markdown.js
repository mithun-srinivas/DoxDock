// pdf.js can return glyph fragments, whole words or entire lines. Group by
// baseline before measuring gaps, including when cells were drawn column-first.
export function readLines({ items, styles }) {
  const runs = items
    .filter((item) => item.str?.trim())
    .map((item) => ({
      text: item.str,
      x: item.transform[4],
      y: item.transform[5],
      width: item.width,
      size: Math.round(item.height || Math.hypot(item.transform[2], item.transform[3])) || 12,
      mono: /mono|courier/i.test(styles[item.fontName]?.fontFamily),
    }))
    .sort((a, b) => b.y - a.y)
  const lines = []
  for (const run of runs) {
    const last = lines.at(-1)
    if (last && last.y - run.y <= Math.max(1, run.size * 0.25)) {
      last.runs.push(run)
      last.size = Math.max(last.size, run.size)
    } else {
      lines.push({ y: run.y, size: run.size, runs: [run] })
    }
  }
  return lines.map(({ y, size, runs }) => {
    runs.sort((a, b) => a.x - b.x)
    const cells = []
    let previous
    for (const run of runs) {
      const gap = previous ? run.x - previous.x - previous.width : Infinity
      if (gap >= size * 1.5) cells.push({ x: run.x, text: '', markdown: '' })
      const cell = cells.at(-1)
      const space =
        cell.text && (gap > size * 0.13 || /\s$/.test(previous.text) || /^\s/.test(run.text)) ? ' ' : ''
      const value = run.text.trim()
      cell.text += space + value
      cell.markdown += space + (run.mono ? codeSpan(value) : escapeText(value))
      previous = run
    }
    return {
      y,
      size,
      cells,
      charWidth: runs[0].width / runs[0].text.length,
      mono: runs.every((run) => run.mono),
      text: cells.map((c) => c.text).join(' '),
      markdown: cells.map((c) => c.markdown).join(' '),
    }
  })
}

function escapeText(text) {
  return text.replace(/([\\`*_[\]<>])/g, '\\$1')
}

function ticks(text, min) {
  let count = min
  for (const match of text.matchAll(/`+/g)) count = Math.max(count, match[0].length + 1)
  return '`'.repeat(count)
}

function codeSpan(text) {
  const fence = ticks(text, 1)
  const padding = /^`|`$/.test(text) ? ' ' : ''
  return fence + padding + text + padding + fence
}

const marker = /^(?:[•●▪◦‣⁃·‒–—-]|\\\*|\d{1,9}[.)])\s+/

function sameColumns(a, b) {
  return (
    a.cells.length >= 2 &&
    a.cells.length === b.cells.length &&
    !marker.test(a.markdown) &&
    !marker.test(b.markdown) &&
    a.cells.every((cell, i) => Math.abs(cell.x - b.cells[i].x) <= a.size * 0.8)
  )
}

function table(rows) {
  const output = rows.map(
    (row) => '| ' + row.cells.map((cell) => cell.markdown.replaceAll('|', '\\|')).join(' | ') + ' |',
  )
  output.splice(1, 0, '| ' + rows[0].cells.map(() => '---').join(' | ') + ' |')
  return output.join('\n')
}

// Infer the common body size across pages, so a title-only first page and
// headings on subsequent pages use the same levels.
export function toMarkdown(pages) {
  const frequencies = new Map()
  for (const lines of pages) {
    for (const line of lines) {
      if (!line.mono) frequencies.set(line.size, (frequencies.get(line.size) || 0) + 1)
    }
  }
  const sizes = [...frequencies.keys()].sort((a, b) => a - b)
  const body = sizes.reduce(
    (best, size) => (frequencies.get(size) > frequencies.get(best) ? size : best),
    sizes[0],
  )
  const headings = sizes.filter((size) => size >= body * 1.18).reverse()
  return pages.map((lines) => formatPage(lines, headings))
}

function formatPage(lines, headings) {
  const blocks = []
  let previousType
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const near = (j) =>
      lines[j] && lines[j - 1].y - lines[j].y <= Math.max(lines[j].size, lines[j - 1].size) * 2.4
    let end = i + 1
    let type = 'paragraph'
    let value = line.markdown
    while (near(end) && sameColumns(line, lines[end])) end++
    if (end > i + 1) {
      type = 'table'
      value = table(lines.slice(i, end))
    } else if (line.mono) {
      type = 'code'
      while (near(end) && lines[end].mono) end++
      const rows = lines.slice(i, end)
      const left = rows.reduce((min, row) => Math.min(min, row.cells[0].x), Infinity)
      const code = rows
        .map((row) => {
          const indent = Math.round((row.cells[0].x - left) / (row.charWidth || row.size * 0.6))
          return ' '.repeat(Math.min(80, indent)) + row.text
        })
        .join('\n')
      const fence = ticks(code, 3)
      value = fence + '\n' + code + '\n' + fence
    } else if (marker.test(value)) {
      type = 'list'
      value = value.replace(marker, (m) => (/^\d/.test(m) ? parseInt(m, 10) + '. ' : '- '))
    } else if (headings.includes(line.size) && line.text.length < 180) {
      type = 'heading'
      value = '#'.repeat(Math.min(6, headings.indexOf(line.size) + 1)) + ' ' + value
    } else {
      value = value.replace(/^(#{1,6}|\+|~{3,})(?=\s|$)/, '\\$1')
    }
    if (type === 'list' && previousType === 'list') blocks[blocks.length - 1] += '\n' + value
    else if (
      type === 'paragraph' &&
      previousType === 'paragraph' &&
      lines[i - 1].y - line.y <= line.size * 1.6
    )
      blocks[blocks.length - 1] += ' ' + value
    else blocks.push(value)
    previousType = type
    i = end - 1
  }
  return blocks.join('\n\n')
}
