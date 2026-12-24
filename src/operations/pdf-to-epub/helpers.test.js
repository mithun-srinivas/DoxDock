import { beforeEach, describe, expect, it, vi } from 'vitest'

const { loadPdf, buildEpub } = vi.hoisted(() => ({
  loadPdf: vi.fn(),
  buildEpub: vi.fn(),
}))

vi.mock('../../lib/pdfjs.js', () => ({
  loadPdf,
  pdfjsLib: {
    ImageKind: {
      GRAYSCALE_1BPP: 1,
      RGB_24BPP: 2,
      RGBA_32BPP: 3,
    },
    OPS: {
      paintImageXObject: 85,
      paintInlineImageXObject: 86,
    },
  },
}))

vi.mock('./epub.js', () => ({ buildEpub }))

import { pdfToEpub } from './helpers.js'

function createTextItem(str, x, y, size = 12) {
  return {
    str,
    transform: [1, 0, 0, size, x, y],
    width: str.length * size,
    height: size,
  }
}

function createPdf({ items = [], language = 'en', numPages = 1 } = {}) {
  const page = {
    getTextContent: vi.fn().mockResolvedValue({
      items,
      lang: language,
    }),
    getOperatorList: vi.fn().mockResolvedValue({
      fnArray: [],
      argsArray: [],
    }),
    cleanup: vi.fn(),
  }

  const pdf = {
    numPages,
    getPage: vi.fn().mockResolvedValue(page),
    getMetadata: vi.fn().mockResolvedValue({
      info: {
        Title: 'Test Document',
        Author: 'Test Author',
      },
      metadata: {
        get: vi.fn((key) => (key === 'dc:language' ? ['fr-CA'] : null)),
      },
    }),
    cleanup: vi.fn().mockResolvedValue(undefined),
  }

  return { pdf, page }
}

function createFile(name = 'document.pdf') {
  return {
    name,
    type: 'application/pdf',
    arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
  }
}

describe('pdfToEpub', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    buildEpub.mockResolvedValue(new Blob(['test'], { type: 'application/epub+zip' }))
  })

  it('extracts text and builds an EPUB with PDF metadata', async () => {
    const { pdf, page } = createPdf({
      items: [
        createTextItem('First paragraph', 40, 700),
        createTextItem('Second paragraph', 40, 670),
        createTextItem('A Section Heading', 40, 630, 24),
      ],
    })

    loadPdf.mockResolvedValue(pdf)

    const result = await pdfToEpub(createFile())

    expect(result).toBeInstanceOf(Blob)
    expect(result.type).toBe('application/epub+zip')

    expect(buildEpub).toHaveBeenCalledOnce()

    const input = buildEpub.mock.calls[0][0]

    expect(input.metadata).toMatchObject({
      title: 'Test Document',
      creator: 'Test Author',
      language: 'fr-CA',
    })

    expect(input.chapters).toHaveLength(1)
    expect(input.chapters[0].title).toBe('Pages 1–1')
    expect(input.chapters[0].blocks).toEqual([
      { type: 'paragraph', text: 'First paragraph' },
      { type: 'paragraph', text: 'Second paragraph' },
      { type: 'heading', level: 2, text: 'A Section Heading' },
    ])

    expect(page.cleanup).toHaveBeenCalledOnce()
    expect(pdf.cleanup).toHaveBeenCalledOnce()
  })

  it('uses the filename when the PDF has no title metadata', async () => {
    const { pdf } = createPdf({
      items: [createTextItem('Readable text', 40, 700)],
    })

    pdf.getMetadata.mockResolvedValue({
      info: {},
      metadata: null,
    })

    loadPdf.mockResolvedValue(pdf)

    await pdfToEpub(createFile('my-notes.pdf'))

    expect(buildEpub.mock.calls[0][0].metadata.title).toBe('my-notes')
    expect(buildEpub.mock.calls[0][0].metadata.language).toBe('en')
  })

  it('groups pages into chapters of up to ten pages', async () => {
    const { pdf } = createPdf({
      items: [createTextItem('Readable text', 40, 700)],
      numPages: 11,
    })

    loadPdf.mockResolvedValue(pdf)

    await pdfToEpub(createFile())

    const chapters = buildEpub.mock.calls[0][0].chapters

    expect(chapters).toHaveLength(2)
    expect(chapters[0].title).toBe('Pages 1–10')
    expect(chapters[0].blocks).toHaveLength(10)
    expect(chapters[1].title).toBe('Pages 11–11')
    expect(chapters[1].blocks).toHaveLength(1)
  })

  it('rejects scanned PDFs without selectable text', async () => {
    const { pdf } = createPdf()
    loadPdf.mockResolvedValue(pdf)

    await expect(pdfToEpub(createFile())).rejects.toThrow('No selectable text was found')

    expect(buildEpub).not.toHaveBeenCalled()
    expect(pdf.cleanup).toHaveBeenCalledOnce()
  })

  it('rejects files that are not PDFs', async () => {
    await expect(
      pdfToEpub({
        name: 'notes.txt',
        type: 'text/plain',
        arrayBuffer: vi.fn(),
      }),
    ).rejects.toThrow('Please select a valid PDF file.')

    expect(loadPdf).not.toHaveBeenCalled()
  })

  it('cleans up the PDF if extraction fails', async () => {
    const { pdf } = createPdf()
    pdf.getPage.mockRejectedValue(new Error('Page read failed'))
    loadPdf.mockResolvedValue(pdf)

    await expect(pdfToEpub(createFile())).rejects.toThrow('Page read failed')

    expect(pdf.cleanup).toHaveBeenCalledOnce()
  })
})
