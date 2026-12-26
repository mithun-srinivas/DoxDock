import { extractPdfText, mapPdfPages } from '../../lib/extractText.js'
import { readLines, toMarkdown } from '../pdf-to-markdown/markdown.js'

export async function extractText(file, { format = 'text' } = {}, onProgress) {
  const markdown = format === 'markdown'
  const pages = markdown
    ? toMarkdown(await mapPdfPages(file, onProgress, readLines))
    : await extractPdfText(file, onProgress)
  const emptyPages = []
  pages.forEach((page, index) => {
    if (!page.trim()) emptyPages.push(index + 1)
  })
  return {
    text: markdown ? pages.filter(Boolean).join('\n\n---\n\n') : pages.join('\n\n\f\n\n').trim(),
    pageCount: pages.length,
    emptyPages,
  }
}
