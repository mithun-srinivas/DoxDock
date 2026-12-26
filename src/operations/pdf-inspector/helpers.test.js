import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/pdfjs.js', () => ({
  loadPdf: vi.fn(),
  pdfjsLib: {
    OPS: {
      setFont: 1,
    },
  },
}))

import { getPdfMetadata, getPdfPageInfo, getPdfEmbeddedFonts } from './helpers.js'

describe('getPdfMetadata', () => {
  it('returns available document information as labeled rows', () => {
    expect(getPdfMetadata({
      Title: 'Project notes',
      Author: 'A. Writer',
      Producer: 'PDF Tool',
      CreationDate: 'D:20260101000000Z',
    })).toEqual([
      { key: 'title', label: 'Title', value: 'Project notes' },
      { key: 'author', label: 'Author', value: 'A. Writer' },
      { key: 'producer', label: 'Producer', value: 'PDF Tool' },
      { key: 'creationDate', label: 'Creation date', value: 'D:20260101000000Z' },
    ])
  })

  it('uses XMP values when Info dictionary values are missing', () => {
    const xmp = { get: vi.fn((key) => key === 'title' ? 'XMP title' : null) }
    expect(getPdfMetadata({}, xmp)).toEqual([
      { key: 'title', label: 'Title', value: 'XMP title' },
    ])
  })

  it('ignores empty metadata values and trims strings', () => {
    expect(getPdfMetadata({ Title: '  Report  ', Author: '', Subject: null })).toEqual([
      { key: 'title', label: 'Title', value: 'Report' },
    ])
  })
})

describe('getPdfPageInfo', () => {
  it('returns page dimensions, orientation, and rotation in points', async () => {
    const pdf = {
      numPages: 3,
      getPage: vi.fn(async (pageNumber) => {
        const dimensions = [
          { width: 595.28, height: 841.89, rotate: 0 },
          { width: 842, height: 595, rotate: 90 },
          { width: 400, height: 400, rotate: 0 },
        ][pageNumber - 1]
        return {
          rotate: dimensions.rotate,
          getViewport: () => ({ width: dimensions.width, height: dimensions.height }),
        }
      }),
    }

    await expect(getPdfPageInfo(pdf)).resolves.toEqual([
      { pageNumber: 1, width: 595.28, height: 841.89, orientation: 'Portrait', rotation: 0 },
      { pageNumber: 2, width: 842, height: 595, orientation: 'Landscape', rotation: 90 },
      { pageNumber: 3, width: 400, height: 400, orientation: 'Square', rotation: 0 },
    ])
    expect(pdf.getPage).toHaveBeenCalledTimes(3)
  })

  it('supports a PDF with no pages', async () => {
    await expect(getPdfPageInfo({ numPages: 0, getPage: vi.fn() })).resolves.toEqual([])
  })
})
describe('getPdfEmbeddedFonts', () => {
  it('returns unique, sorted font names', async () => {
    const fontObjects = {
      font1: { name: 'Arial', attached: true },
      font2: { name: 'Times New Roman', attached: true },
      font3: { name: 'Arial', attached: true },
    }

    const pdf = {
      numPages: 1,
      getPage: vi.fn(async () => ({
        getOperatorList: async () => ({
          fnArray: [1, 1, 1],
          argsArray: [['font1'], ['font2'], ['font3']],
        }),
        commonObjs: {
          get: (id) => fontObjects[id],
        },
      })),
    }

    await expect(getPdfEmbeddedFonts(pdf)).resolves.toEqual([
      'Arial',
      'Times New Roman',
    ])
  })
})
