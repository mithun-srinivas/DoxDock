import { describe, expect, it } from 'vitest'
import {
  countBookmarks,
  validateBookmarks,
} from './helpers.js'

describe('PDF bookmarks helpers', () => {
  describe('countBookmarks', () => {
    it('counts top-level bookmarks', () => {
      const bookmarks = [
        { title: 'Introduction', children: [] },
        { title: 'Conclusion', children: [] },
      ]

      expect(countBookmarks(bookmarks)).toBe(2)
    })

    it('counts nested bookmarks recursively', () => {
      const bookmarks = [
        {
          title: 'Chapter 1',
          children: [
            { title: 'Section 1', children: [] },
            {
              title: 'Section 2',
              children: [
                { title: 'Subsection', children: [] },
              ],
            },
          ],
        },
      ]

      expect(countBookmarks(bookmarks)).toBe(4)
    })

    it('returns zero for an empty bookmark list', () => {
      expect(countBookmarks([])).toBe(0)
    })
  })

  describe('validateBookmarks', () => {
    it('accepts valid bookmarks and nested bookmarks', () => {
      const bookmarks = [
        {
          title: 'Introduction',
          pageIndex: 0,
          children: [
            {
              title: 'Overview',
              pageIndex: 1,
              children: [],
            },
          ],
        },
      ]

      expect(() => validateBookmarks(bookmarks, 3)).not.toThrow()
    })

    it('rejects an empty bookmark title', () => {
      expect(() =>
        validateBookmarks(
          [{ title: '  ', pageIndex: 0, children: [] }],
          3,
        ),
      ).toThrow('Every bookmark must have a title.')
    })

    it('rejects a negative page index', () => {
      expect(() =>
        validateBookmarks(
          [{ title: 'Introduction', pageIndex: -1, children: [] }],
          3,
        ),
      ).toThrow('Invalid page for bookmark "Introduction".')
    })

    it('rejects a page index outside the PDF', () => {
      expect(() =>
        validateBookmarks(
          [{ title: 'Conclusion', pageIndex: 3, children: [] }],
          3,
        ),
      ).toThrow('Invalid page for bookmark "Conclusion".')
    })

    it('rejects a non-array bookmark list', () => {
      expect(() => validateBookmarks(null, 3)).toThrow(
        'Bookmarks must be an array.',
      )
    })
  })
})

describe('writeBookmarks', () => {
  it('writes nested bookmarks that survive saving and reloading', async () => {
    const { PDFDocument, PDFName } = await import('pdf-lib')
    const { writeBookmarks } = await import('./helpers.js')

    const pdf = await PDFDocument.create()
    pdf.addPage()
    pdf.addPage()
    pdf.addPage()

    const bookmarks = [
      {
        title: 'Introduction',
        pageIndex: 0,
        children: [
          {
            title: 'Overview',
            pageIndex: 1,
            children: [],
          },
        ],
      },
      {
        title: 'Conclusion',
        pageIndex: 2,
        children: [],
      },
    ]

    writeBookmarks(pdf, bookmarks)

    const bytes = await pdf.save()
    const reloaded = await PDFDocument.load(bytes)

    const outlinesRef = reloaded.catalog.dict.get(PDFName.of('Outlines'))
    const root = reloaded.context.lookup(outlinesRef)

    expect(root.get(PDFName.of('Count')).asNumber()).toBe(3)

    const firstRef = root.get(PDFName.of('First'))
    const first = reloaded.context.lookup(firstRef)

    expect(first.get(PDFName.of('Title')).decodeText()).toBe('Introduction')
    expect(first.get(PDFName.of('Count')).asNumber()).toBe(1)

    const childRef = first.get(PDFName.of('First'))
    const child = reloaded.context.lookup(childRef)

    expect(child.get(PDFName.of('Title')).decodeText()).toBe('Overview')

    const secondRef = first.get(PDFName.of('Next'))
    const second = reloaded.context.lookup(secondRef)

    expect(second.get(PDFName.of('Title')).decodeText()).toBe('Conclusion')
  })

  it('removes the outline when given an empty bookmark list', async () => {
    const { PDFDocument, PDFName } = await import('pdf-lib')
    const { writeBookmarks } = await import('./helpers.js')

    const pdf = await PDFDocument.create()
    pdf.addPage()

    writeBookmarks(pdf, [])

    expect(pdf.catalog.dict.has(PDFName.of('Outlines'))).toBe(false)
  })
})
