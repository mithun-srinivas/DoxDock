import { describe, expect, it } from 'vitest'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { csvToPdf } from './helpers.js'

const csv = (text) => new File([text], 'table.csv', { type: 'text/csv' })

/** The texts on every page of the PDF, in the order in which they are drawn. */
async function readPages(blob) {
  const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), verbosity: 0 })
  const pdf = await task.promise
  const pages = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const { items } = await (await pdf.getPage(i)).getTextContent()
    pages.push(items.map((item) => item.str).filter((str) => str.trim()))
  }
  await task.destroy()
  return pages
}

describe('csvToPdf', () => {
  it('draws every cell, header first', async () => {
    const pages = await readPages(await csvToPdf(csv('Item,Price\nTea,20\nMilk,30\n')))
    expect(pages).toEqual([['Item', 'Price', 'Tea', '20', 'Milk', '30']])
  })

  // The tests run without OffscreenCanvas, so boxes are painted here. The text is stored all the same.
  it('converts text that the standard PDF fonts cannot encode', async () => {
    const text = 'नाम,Price\nचाय,₹20\nCafé → 2,३०\n'
    const pages = await readPages(await csvToPdf(csv(text)))
    expect(pages[0].join('|')).toBe('नाम|Price|चाय|₹|20|Café|→ |2|३०')
  })

  it('converts a tab inside a cell', async () => {
    const pages = await readPages(await csvToPdf(csv('a,b\n"one\ttwo",3\n')))
    expect(pages[0].join('|')).toBe('a|b|one|two|3')
  })

  it('does not cut an emoji in half at the 60 character limit', async () => {
    const pages = await readPages(await csvToPdf(csv(`a\n${'x'.repeat(59)}🙂🙂\n`)))
    expect(pages[0].join('|')).toBe(`a|${'x'.repeat(59)}|🙂`)
  })
})
