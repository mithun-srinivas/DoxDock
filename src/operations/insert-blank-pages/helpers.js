import { PDFDocument } from 'pdf-lib'

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] }

/** Returns the 0-based positions (in the original document) to insert before. */
export function insertPositions(total, { position = 'end', pages = '', every = 1 } = {}) {
  if (position === 'start') return [0]
  if (position === 'end') return [total]

  if (position === 'every') {
    const n = Number(every)
    if (!Number.isInteger(n) || n < 1) throw new Error('Enter a whole number of 1 or more.')
    const out = []
    // Blank pages separate groups, so none is added after the last page.
    for (let i = n; i < total; i += n) out.push(i)
    if (!out.length) throw new Error(`This PDF has too few pages to split into groups of ${n}.`)
    return out
  }

  const parts = String(pages).split(',').map((s) => s.trim())
  const numbers = parts.map(Number)
  if (parts.some((s) => !/^\d+$/.test(s)) || numbers.some((n) => n < 1 || n > total)) {
    throw new Error(`Enter page numbers from 1 to ${total}, separated by commas.`)
  }
  return [...new Set(numbers)].sort((a, b) => a - b)
}

export async function insertBlankPages(file, opts = {}, onProgress) {
  let doc
  try {
    doc = await PDFDocument.load(await file.arrayBuffer())
  } catch {
    throw new Error('Could not read this PDF. Encrypted PDFs are not supported.')
  }
  onProgress?.(0.3, 'Inserting pages…')

  const original = doc.getPages()
  const positions = insertPositions(original.length, opts)

  // Work backwards so earlier positions do not shift.
  for (const index of [...positions].reverse()) {
    const neighbour = original[Math.max(index - 1, 0)]
    const fixed = SIZES[opts.size]
    if (fixed) {
      doc.insertPage(index, fixed)
    } else {
      const { width, height } = neighbour.getCropBox()
      doc.insertPage(index, [width, height]).setRotation(neighbour.getRotation())
    }
  }

  onProgress?.(0.8, 'Saving…')
  const bytes = await doc.save()
  onProgress?.(1, 'Done')
  return new Blob([bytes], { type: 'application/pdf' })
}
