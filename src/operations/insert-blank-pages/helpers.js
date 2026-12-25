import { PageSizes } from 'pdf-lib'
import { editPdf } from '../../lib/pdfEdit.js'
export function positions(count, mode, n) {
  if (mode === 'start') return [0]
  if (mode === 'end') return [count]
  if (!Number.isInteger(n) || n < 1 || n > count)
    throw new Error('Enter a page number between 1 and ' + count + '.')
  if (mode === 'after') return [n]
  return Array.from({ length: Math.floor(count / n) }, (_, i) => (i + 1) * n)
}
export function insert(file, { mode, n, size }, progress) {
  return editPdf(
    file,
    (pdf) => {
      const pages = pdf.getPages().slice()
      for (const at of positions(pages.length, mode, n).reverse()) {
        const neighbor = pages[Math.max(0, at - 1)]
        const { width, height } = neighbor.getCropBox()
        const blank = pdf.insertPage(at, size === 'match' ? [width, height] : PageSizes[size])
        if (size === 'match') blank.setRotation(neighbor.getRotation())
      }
    },
    progress,
  )
}
