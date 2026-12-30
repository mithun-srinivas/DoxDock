import { beforeEach, describe, expect, it, vi } from 'vitest'

const { loadPdf } = vi.hoisted(() => ({
  loadPdf: vi.fn(),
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

import { extractPdfImages } from './helpers.js'

function createFile() {
  return {
    name: 'test.pdf',
    arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
  }
}

function createPdf(page) {
  return {
    numPages: 1,
    getPage: vi.fn().mockResolvedValue(page),
    destroy: vi.fn().mockResolvedValue(undefined),
  }
}

function createPage(operators = [], objects = {}) {
  return {
    getOperatorList: vi.fn().mockResolvedValue({
      fnArray: operators.map((item) => item.operator),
      argsArray: operators.map((item) => item.args),
    }),
    objs: {
      get: vi.fn((id, callback) => callback(objects[id])),
    },
    cleanup: vi.fn(),
  }
}

describe('extractPdfImages', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns an empty result when no images exist', async () => {
    const page = createPage()
    const pdf = createPdf(page)
    loadPdf.mockResolvedValue(pdf)

    const result = await extractPdfImages(createFile())

    expect(result.images).toEqual([])
    expect(result.skipped.count).toBe(0)
    expect(page.cleanup).toHaveBeenCalledOnce()
    expect(pdf.destroy).toHaveBeenCalledOnce()
  })

  it('loads the PDF from the selected file', async () => {
    const pdf = createPdf(createPage())
    loadPdf.mockResolvedValue(pdf)

    await extractPdfImages(createFile())

    expect(loadPdf).toHaveBeenCalledOnce()
    expect(loadPdf.mock.calls[0][0]).toBeInstanceOf(Uint8Array)
  })

  it('reports progress while scanning pages', async () => {
    const page = createPage()
    const pdf = createPdf(page)
    const onProgress = vi.fn()
    loadPdf.mockResolvedValue(pdf)

    await extractPdfImages(createFile(), onProgress)

    expect(onProgress).toHaveBeenCalledWith(0.05, 'Opening PDF…')
    expect(onProgress).toHaveBeenCalledWith(0.9, 'Scanning page 1 of 1…')
    expect(onProgress).toHaveBeenLastCalledWith(1, 'Done')
  })

  it('cleans up the PDF when loading fails', async () => {
    loadPdf.mockRejectedValue(new Error('Invalid PDF'))

    await expect(extractPdfImages(createFile())).rejects.toThrow(
      'Could not extract images from this PDF',
    )
  })

  it('cleans up the PDF when page extraction fails', async () => {
    const page = createPage()
    page.getOperatorList.mockRejectedValue(new Error('Page failed'))
    const pdf = createPdf(page)
    loadPdf.mockResolvedValue(pdf)

    await expect(extractPdfImages(createFile())).rejects.toThrow(
      'Could not extract images from this PDF',
    )

    expect(page.cleanup).toHaveBeenCalledOnce()
    expect(pdf.destroy).toHaveBeenCalledOnce()
  })

  it('skips image objects that cannot be retrieved', async () => {
    const page = createPage([{ operator: 85, args: ['missing-image'] }])
    page.objs.get.mockImplementation(() => {
      throw new Error('Missing image')
    })

    const pdf = createPdf(page)
    loadPdf.mockResolvedValue(pdf)

    const result = await extractPdfImages(createFile())

    expect(result.images).toHaveLength(0)
    expect(result.skipped.count).toBe(1)
  })

  it('extracts an inline RGBA image as a PNG blob', async () => {
    const imageData = {
      width: 1,
      height: 1,
      kind: 3,
      data: new Uint8ClampedArray([255, 0, 0, 255]),
    }

    const context = {
      createImageData: vi.fn(() => ({
        data: new Uint8ClampedArray(4),
      })),
      putImageData: vi.fn(),
    }

    const canvas = {
      getContext: vi.fn(() => context),
      toBlob: vi.fn((callback) => {
        callback(new Blob(['png-data'], { type: 'image/png' }))
      }),
    }

    vi.stubGlobal('document', {
      createElement: vi.fn(() => canvas),
    })

    try {
      const page = createPage([{ operator: 86, args: [imageData] }])
      const pdf = createPdf(page)
      loadPdf.mockResolvedValue(pdf)

      const result = await extractPdfImages(createFile())

      expect(result.images).toHaveLength(1)
      expect(result.images[0].blob.type).toBe('image/png')
      expect(result.images[0].filename).toBe('image-001.png')
      expect(result.images[0].pageNumber).toBe(1)
      expect(context.putImageData).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
