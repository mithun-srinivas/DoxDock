import { describe, expect, it, vi } from 'vitest'
import { inflateSync } from 'node:zlib'
import { PDFDocument, PDFRawStream } from 'pdf-lib'

vi.mock('../../lib/pdfjs.js', () => ({ loadPdf: vi.fn() }))

import {
  extractOcrRegions,
  sampleBackgroundColor,
  isRegionModified,
  exportScannedPdf,
} from './helpers.js'

describe('edit-scanned-pdf helpers', () => {
  it('samples median background color from border around bbox', () => {
    const w = 20
    const h = 20
    const data = new Uint8ClampedArray(w * h * 4)
    // Fill entire image with cream color (240, 232, 210)
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = 240
      data[i * 4 + 1] = 232
      data[i * 4 + 2] = 210
      data[i * 4 + 3] = 255
    }
    const hex = sampleBackgroundColor({ data }, w, h, { x0: 5, y0: 5, x1: 15, y1: 12 })
    expect(hex).toBe('#f0e8d2')
  })

  it('extracts OCR line regions mapped from canvas pixels to PDF points', () => {
    const mockData = {
      blocks: [
        {
          paragraphs: [
            {
              lines: [
                {
                  text: '  Hello   World \n',
                  bbox: { x0: 100, y0: 200, x1: 300, y1: 240 },
                },
                {
                  text: '   ',
                  bbox: { x0: 10, y0: 10, x1: 50, y1: 20 },
                },
              ],
            },
          ],
        },
      ],
    }

    // Canvas is 2x PDF points (1200x1600 px -> 600x800 pt)
    const regions = extractOcrRegions(mockData, 1200, 1600, 600, 800, 0, null)
    expect(regions).toHaveLength(1)
    expect(regions[0]).toMatchObject({
      page: 0,
      x: 50,
      y: 100,
      w: 100,
      h: 20,
      originalText: 'Hello World',
      text: 'Hello World',
      bgColor: '#ffffff',
      fontFamily: 'Helvetica',
    })
    expect(regions[0].fontSize).toBeCloseTo(15.6, 1)
    expect(isRegionModified(regions[0])).toBe(false)
  })

  it('exports PDF covering and retyping only modified regions', async () => {
    const src = await PDFDocument.create()
    src.addPage([400, 600])
    const srcBytes = await src.save()

    const regions = [
      {
        id: 'r1',
        page: 0,
        x: 50,
        y: 100,
        w: 120,
        h: 20,
        originalText: 'Old Title',
        text: 'New Title',
        fontSize: 16,
        fontFamily: 'Helvetica',
        color: '#000000',
        bgColor: '#ffffff',
        bold: false,
        italic: false,
      },
      {
        id: 'r2',
        page: 0,
        x: 50,
        y: 200,
        w: 100,
        h: 16,
        originalText: 'Untouched',
        text: 'Untouched',
        fontSize: 12,
        fontFamily: 'Helvetica',
        color: '#000000',
        bgColor: '#ffffff',
        bold: false,
        italic: false,
      },
    ]

    const blob = await exportScannedPdf(srcBytes, regions)
    expect(blob.type).toBe('application/pdf')
    const outBytes = new Uint8Array(await blob.arrayBuffer())
    const outDoc = await PDFDocument.load(outBytes)
    expect(outDoc.getPageCount()).toBe(1)

    // Verify the PDF content stream contains a cover rectangle ('re') and replacement text ('New Title' as hex)
    const streams = []
    const decoder = new TextDecoder('latin1')
    for (const [, obj] of outDoc.context.enumerateIndirectObjects()) {
      if (obj instanceof PDFRawStream) {
        try {
          streams.push(decoder.decode(inflateSync(obj.contents)))
        } catch {
          streams.push(decoder.decode(obj.contents))
        }
      }
    }
    const content = streams.join('\n')
    const toHex = (s) =>
      Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0').toUpperCase()).join('')
    expect(content).toContain('1 1 1 rg')
    expect(content).toContain(toHex('New Title'))
    expect(content).not.toContain(toHex('Untouched'))
  })
})
