import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFName, PDFString, degrees, StandardFonts } from 'pdf-lib'
import { computeHalfCropBoxes, groupPagesByText, splitPdf } from './helpers.js'

async function makePdfFile(sizes, name = 'sample.pdf') {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const [index, size] of sizes.entries()) {
    const page = doc.addPage(size)
    page.drawText(`Page ${index + 1}`, { x: 12, y: 12, size: 10, font })
  }
  const bytes = await doc.save()
  return {
    name,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
}

describe('groupPagesByText', () => {
  it('starts a new group at every page containing the phrase (case-insensitive)', () => {
    const pages = ['Cover page', 'Chapter 1 intro', 'Details', 'CHAPTER 2 start', 'More text']
    expect(groupPagesByText(pages, 'chapter')).toEqual([[0], [1, 2], [3, 4]])
  })

  it('supports case-sensitive matching', () => {
    const pages = ['chapter 1', 'Chapter 2', 'Body', 'Chapter 3']
    expect(groupPagesByText(pages, 'Chapter', { caseSensitive: true })).toEqual([[0], [1, 2], [3]])
  })

  it('does not create an empty leading group when page 1 matches', () => {
    const pages = ['Invoice 1', 'Item A', 'Invoice 2', 'Item B']
    expect(groupPagesByText(pages, 'Invoice')).toEqual([
      [0, 1],
      [2, 3],
    ])
  })

  it('returns an empty array when no page contains the phrase', () => {
    expect(groupPagesByText(['Hello', 'World'], 'Missing')).toEqual([])
  })

  it('rejects an empty phrase', () => {
    expect(() => groupPagesByText(['Hello'], '   ')).toThrow('Enter a phrase')
  })
})

describe('computeHalfCropBoxes', () => {
  const box = { x: 0, y: 0, width: 600, height: 400 }

  it('splits left and right horizontally at 0 degrees', () => {
    expect(computeHalfCropBoxes(box, 0)).toEqual([
      { x: 0, y: 0, width: 300, height: 400 },
      { x: 300, y: 0, width: 300, height: 400 },
    ])
  })

  it('reverses left and right at 180 degrees', () => {
    expect(computeHalfCropBoxes(box, 180)).toEqual([
      { x: 300, y: 0, width: 300, height: 400 },
      { x: 0, y: 0, width: 300, height: 400 },
    ])
  })

  it('splits along the height axis for 90 and 270 degree rotated pages', () => {
    expect(computeHalfCropBoxes(box, 90)).toEqual([
      { x: 0, y: 0, width: 600, height: 200 },
      { x: 0, y: 200, width: 600, height: 200 },
    ])
    expect(computeHalfCropBoxes(box, 270)).toEqual([
      { x: 0, y: 200, width: 600, height: 200 },
      { x: 0, y: 0, width: 600, height: 200 },
    ])
  })

  it('preserves non-zero box origins and odd dimensions', () => {
    const offset = { x: 10, y: 20, width: 501, height: 300 }
    expect(computeHalfCropBoxes(offset, 0)).toEqual([
      { x: 10, y: 20, width: 250.5, height: 300 },
      { x: 260.5, y: 20, width: 250.5, height: 300 },
    ])
  })
})

describe('splitPdf bookmarks mode', () => {
  /** Each page is 100 pt wide plus its page number, so that pages can be told apart. */
  async function makeBook(pageCount, chapters) {
    const doc = await PDFDocument.create()
    const pages = Array.from({ length: pageCount }, (_, i) => doc.addPage([101 + i, 200]))
    const outlines = doc.context.nextRef()
    const refs = chapters.map(() => doc.context.nextRef())
    chapters.forEach(([title, page], i) => {
      const item = { Title: PDFString.of(title), Parent: outlines, Dest: [pages[page - 1].ref, 'Fit'] }
      if (refs[i + 1]) item.Next = refs[i + 1]
      doc.context.assign(refs[i], doc.context.obj(item))
    })
    doc.context.assign(outlines, doc.context.obj({ First: refs[0], Last: refs.at(-1) }))
    doc.catalog.set(PDFName.of('Outlines'), outlines)
    const bytes = await doc.save()
    return { name: 'book.pdf', arrayBuffer: async () => bytes }
  }

  async function splitBook(...book) {
    const files = {}
    for (const { filename, blob } of await splitPdf(await makeBook(...book), { mode: 'bookmarks' })) {
      const doc = await PDFDocument.load(await blob.arrayBuffer())
      files[filename] = doc.getPages().map((page) => page.getWidth() - 100)
    }
    return files
  }

  it('puts the pages before the first bookmark into their own file', async () => {
    const chapters = [
      ['Intro', 3],
      ['End', 5],
    ]
    expect(await splitBook(6, chapters)).toEqual({
      'book-00-front.pdf': [1, 2],
      'book-01-Intro.pdf': [3, 4],
      'book-02-End.pdf': [5, 6],
    })
  })

  it('adds no extra file when the first bookmark is on page 1', async () => {
    const chapters = [
      ['Intro', 1],
      ['End', 3],
    ]
    expect(await splitBook(3, chapters)).toEqual({
      'book-01-Intro.pdf': [1, 2],
      'book-02-End.pdf': [3],
    })
  })

  it('starts at the earliest page when bookmarks are out of order', async () => {
    const chapters = [
      ['Second', 4],
      ['First', 2],
    ]
    const files = await splitBook(5, chapters)
    expect(files['book-00-front.pdf']).toEqual([1])
    expect(files['book-02-First.pdf']).toEqual([2, 3, 4, 5])
  })
})

describe('splitPdf half mode', () => {
  it('splits page count into two PDF files', async () => {
    const file = await makePdfFile([
      [200, 300],
      [200, 300],
      [200, 300],
      [200, 300],
      [200, 300],
    ])
    const results = await splitPdf(file, { mode: 'half', halfKind: 'pages' })
    expect(results).toHaveLength(2)
    expect(results[0].filename).toBe('sample-part1-pages1-3.pdf')
    expect(results[1].filename).toBe('sample-part2-pages4-5.pdf')

    const d1 = await PDFDocument.load(await results[0].blob.arrayBuffer())
    const d2 = await PDFDocument.load(await results[1].blob.arrayBuffer())
    expect(d1.getPageCount()).toBe(3)
    expect(d2.getPageCount()).toBe(2)
  })

  it('rejects splitting a single-page PDF into two files', async () => {
    const file = await makePdfFile([[200, 300]])
    await expect(splitPdf(file, { mode: 'half', halfKind: 'pages' })).rejects.toThrow('only 1 page')
  })

  it('slices every page into left and right CropBox halves in a single PDF', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([600, 400])
    const rotated = doc.addPage([400, 600])
    rotated.setRotation(degrees(90))
    const bytes = await doc.save()
    const file = {
      name: 'book.pdf',
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    }

    const results = await splitPdf(file, { mode: 'half', halfKind: 'slice' })
    expect(results).toHaveLength(1)
    expect(results[0].filename).toBe('book-sliced.pdf')

    const out = await PDFDocument.load(await results[0].blob.arrayBuffer())
    expect(out.getPageCount()).toBe(4)
    expect(out.getPage(0).getCropBox()).toEqual({ x: 0, y: 0, width: 300, height: 400 })
    expect(out.getPage(1).getCropBox()).toEqual({ x: 300, y: 0, width: 300, height: 400 })
    expect(out.getPage(2).getCropBox()).toEqual({ x: 0, y: 0, width: 400, height: 300 })
    expect(out.getPage(3).getCropBox()).toEqual({ x: 0, y: 300, width: 400, height: 300 })
  })
})
