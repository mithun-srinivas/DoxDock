import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

const { loadPdfMock, pdfjsLibMock } = vi.hoisted(() => ({
  loadPdfMock: vi.fn(),
  pdfjsLibMock: {
    OPS: {
      paintImageXObject: 85,
      paintImageXObjectRepeat: 88,
    },
    Util: {
      transform: vi.fn(() => [12, 0, 0, 12, 10, 20]),
    },
  },
}))

vi.mock('../../lib/pdfjs.js', () => ({
  loadPdf: loadPdfMock,
  pdfjsLib: pdfjsLibMock,
}))

import { pdfToHtml } from './helpers.js'

function createPdfFixture({ renderError } = {}) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ({})),
    toDataURL: vi.fn(() => 'data:image/png;base64,preview'),
  }

  const page = {
    getOperatorList: vi.fn().mockResolvedValue({
      fnArray: [],
      argsArray: [],
    }),
    getTextContent: vi.fn().mockResolvedValue({
      items: [
        {
          str: 'Hello <world> & friends',
          transform: [1, 0, 0, 1, 10, 20],
          height: 12,
        },
      ],
    }),
    getViewport: vi.fn(() => ({
      width: 100,
      height: 200,
      transform: [1, 0, 0, 1, 0, 0],
    })),
    render: vi.fn(() => ({
      promise: renderError
        ? Promise.reject(renderError)
        : Promise.resolve(),
    })),
    cleanup: vi.fn(),
  }

  const pdf = {
    numPages: 1,
    getPage: vi.fn().mockResolvedValue(page),
    cleanup: vi.fn().mockResolvedValue(),
  }

  const file = {
    name: 'report.pdf',
    arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
  }

  vi.stubGlobal('document', {
    createElement: vi.fn(() => canvas),
  })

  loadPdfMock.mockResolvedValue(pdf)

  return { canvas, file, page, pdf }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('PDF to HTML', () => {
  it.each(['semantic', 'positioned'])(
    'creates standalone HTML using the %s layout',
    async (layout) => {
      const { canvas, file, page, pdf } = createPdfFixture()

      const blob = await pdfToHtml(file, { layout })
      const html = await blob.text()

      expect(blob.type).toBe('text/html;charset=utf-8')
      expect(html).toContain('<!DOCTYPE html>')
      expect(html).toContain('data:image/png;base64,preview')
      expect(html).toContain('Hello &lt;world&gt; &amp; friends')

      if (layout === 'semantic') {
        expect(html).toContain('class="page-text"')
        expect(html).toContain('View original page appearance')
      } else {
        expect(html).toContain('class="positioned-page"')
        expect(html).toContain('class="pdf-text"')
      }

      expect(page.cleanup).toHaveBeenCalledOnce()
      expect(pdf.cleanup).toHaveBeenCalledOnce()
      expect(canvas.width).toBe(0)
      expect(canvas.height).toBe(0)
    },
  )

  it('rejects unsupported layouts and invalid scales', async () => {
    const file = {
      name: 'report.pdf',
      arrayBuffer: vi.fn(),
    }

    await expect(
      pdfToHtml(file, { layout: 'unsupported' }),
    ).rejects.toThrow('Unsupported HTML layout.')

    await expect(
      pdfToHtml(file, { scale: 0 }),
    ).rejects.toThrow('Scale must be a positive number.')

    await expect(
      pdfToHtml(file, { scale: Infinity }),
    ).rejects.toThrow('Scale must be a positive number.')

    expect(file.arrayBuffer).not.toHaveBeenCalled()
    expect(loadPdfMock).not.toHaveBeenCalled()
  })

  it('cleans up the page and PDF when rendering fails', async () => {
    const renderError = new Error('Canvas rendering failed')
    const { canvas, file, page, pdf } = createPdfFixture({
      renderError,
    })

    await expect(
      pdfToHtml(file, { layout: 'semantic' }),
    ).rejects.toThrow('Canvas rendering failed')

    expect(page.cleanup).toHaveBeenCalledOnce()
    expect(pdf.cleanup).toHaveBeenCalledOnce()
    expect(canvas.width).toBe(0)
    expect(canvas.height).toBe(0)
  })
})
