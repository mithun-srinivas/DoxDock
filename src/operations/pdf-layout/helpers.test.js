import { describe, expect, it, vi } from 'vitest'
import { PDFArray, PDFDocument, PDFDict, PDFName, degrees } from 'pdf-lib'
import { inflateSync } from 'node:zlib'
import { bookletOrder, gridFor, layoutPdf } from './helpers.js'

const ENCRYPTED_PDF_BASE64 = [
  'JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwg',
  'L1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2Ug',
  'L1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCAxMDAgMTAwXSAvUmVzb3VyY2VzIDw8ID4+IC9Db250ZW50cyA0IDAg',
  'UiA+PgplbmRvYmoKNCAwIG9iago8PCAvTGVuZ3RoIDIgPj4Kc3RyZWFtCkgICmVuZHN0cmVhbQplbmRvYmoKNSAwIG9i',
  'ago8PCAvRmlsdGVyIC9TdGFuZGFyZCAvViAxIC9SIDIgL08gPDk0ZTgwOTQ0MTk2NjJhNzc0NDJmYjA3MmUzZDlmMTll',
  'OWQxMzBlYzA5YTRkMDA2MWU3OGZlOTIwZjdhYjYyZj4gL1UgPGIxZjYyNTY4OWJjYTEzNTZkMTI1NDUzYzQzY2ZhNzUw',
  'YzAyOTZiNWMyNzFjMDNmMWNjMzU5ZmE2NThhNGZhMjE+IC9QIC00ID4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAw',
  'MCA2NTUzNSBmIAowMDAwMDAwMDA5IDAwMDAwIG4gCjAwMDAwMDAwNTggMDAwMDAgbiAKMDAwMDAwMDExNSAwMDAwMCBu',
  'IAowMDAwMDAwMjE5IDAwMDAwIG4gCjAwMDAwMDAyNzAgMDAwMDAgbiAKdHJhaWxlcgo8PCAvU2l6ZSA2IC9Sb290IDEg',
  'MCBSIC9FbmNyeXB0IDUgMCBSIC9JRCBbPDAwMTEyMjMzNDQ1NTY2Nzc4ODk5YWFiYmNjZGRlZWZmPiA8MDAxMTIyMzM0',
  'NDU1NjY3Nzg4OTlhYWJiY2NkZGVlZmY+XSA+PgpzdGFydHhyZWYKNDY1CiUlRU9GCg==',
].join('')

async function pdfFile(pageCount, { rotatePage, rotation = 90, cropPage, blankPage } = {}) {
  const doc = await PDFDocument.create()
  for (let index = 0; index < pageCount; index++) {
    const page = doc.addPage([200, 300])
    if (index !== blankPage) page.drawRectangle({ x: 20, y: 30, width: 80, height: 120 })
    if (index === cropPage) page.setCropBox(40, 50, 100, 160)
    if (index === rotatePage) page.setRotation(degrees(rotation))
  }
  const bytes = await doc.save()
  return {
    name: 'source.pdf',
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
}

async function readPdf(blob) {
  return PDFDocument.load(await blob.arrayBuffer())
}

function embeddedPageForm(doc) {
  const xObjects = doc.getPage(0).node.Resources().lookup(PDFName.of('XObject'), PDFDict)
  return doc.context.lookup(xObjects.values()[0])
}

async function textFieldPdfFile(value) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300, 400])
  const font = await doc.embedFont('Helvetica')
  const field = doc.getForm().createTextField('visibleText')
  field.setText(value)
  field.addToPage(page, { x: 10, y: 10, width: 200, height: 24, font })
  const bytes = await doc.save()
  return {
    name: 'form.pdf',
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
}

function fileFromBase64(base64) {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
  return { arrayBuffer: async () => bytes.buffer }
}

describe('gridFor', () => {
  it.each([
    [1, 'portrait', { rows: 1, columns: 1 }],
    [1, 'landscape', { rows: 1, columns: 1 }],
    [2, 'portrait', { rows: 2, columns: 1 }],
    [2, 'landscape', { rows: 1, columns: 2 }],
    [4, 'portrait', { rows: 2, columns: 2 }],
    [4, 'landscape', { rows: 2, columns: 2 }],
    [6, 'portrait', { rows: 3, columns: 2 }],
    [6, 'landscape', { rows: 2, columns: 3 }],
    [9, 'portrait', { rows: 3, columns: 3 }],
    [9, 'landscape', { rows: 3, columns: 3 }],
  ])('uses the %i-up %s grid', (perSheet, orientation, expected) => {
    expect(gridFor(perSheet, orientation)).toEqual(expected)
  })
})

describe('bookletOrder', () => {
  it('orders eight pages by front and back in one-based reading order', () => {
    expect(bookletOrder(8).map((side) => side.map((index) => (index == null ? null : index + 1)))).toEqual([
      [8, 1],
      [2, 7],
      [6, 3],
      [4, 5],
    ])
  })

  it.each([
    [
      1,
      [
        [null, 1],
        [null, null],
      ],
    ],
    [
      5,
      [
        [null, 1],
        [2, null],
        [null, 3],
        [4, 5],
      ],
    ],
    [
      6,
      [
        [null, 1],
        [2, null],
        [6, 3],
        [4, 5],
      ],
    ],
  ])('pads and orders %i pages', (pageCount, expected) => {
    expect(
      bookletOrder(pageCount).map((side) => side.map((index) => (index == null ? null : index + 1))),
    ).toEqual(expected)
  })
})

describe('layoutPdf', () => {
  it('writes reading-order pages onto landscape sheets in the requested grid', async () => {
    const blob = await layoutPdf(await pdfFile(5), {
      perSheet: 4,
      orientation: 'landscape',
      paper: 'letter',
    })
    const result = await readPdf(blob)

    expect(blob.type).toBe('application/pdf')
    expect(result.getPages()).toHaveLength(2)
    expect(result.getPage(0).getSize()).toEqual({ width: 792, height: 612 })
  })

  it('forces booklet output to two-up landscape and leaves padded slots blank', async () => {
    const blob = await layoutPdf(await pdfFile(5), { booklet: true, paper: 'a4' })
    const result = await readPdf(blob)

    expect(result.getPages()).toHaveLength(4)
    expect(result.getPage(0).getSize()).toEqual({ width: 841.89, height: 595.28 })
    expect(result.getPage(0).node.Contents()).not.toBeNull()
  })

  it('preserves CropBox clipping and applies page rotation when embedding', async () => {
    const blob = await layoutPdf(await pdfFile(1, { rotatePage: 0, cropPage: 0 }), {
      perSheet: 1,
    })
    const result = await readPdf(blob)
    const resources = result.getPage(0).node.Resources()
    const xObjects = resources.lookup(PDFName.of('XObject'), PDFDict)
    const embeddedRef = xObjects.values()[0]
    const embeddedPage = result.context.lookup(embeddedRef)
    const box = embeddedPage.dict.lookup(PDFName.of('BBox'), PDFArray)
    const matrix = embeddedPage.dict.lookup(PDFName.of('Matrix'), PDFArray)

    expect(box.asArray().map((value) => value.asNumber())).toEqual([40, 50, 140, 210])
    expect(matrix.asArray().map((value) => value.asNumber())).toEqual([0, -1, 1, 0, -50, 140])
    expect(result.getPage(0).getRotation().angle).toBe(0)
  })

  it.each([
    [180, [-1, 0, 0, -1, 200, 300]],
    [270, [0, 1, -1, 0, 300, 0]],
  ])('applies a %i-degree source rotation', async (rotation, expectedMatrix) => {
    const blob = await layoutPdf(await pdfFile(1, { rotatePage: 0, rotation }))
    const result = await readPdf(blob)
    const embedded = embeddedPageForm(result)
    const matrix = embedded.dict.lookup(PDFName.of('Matrix'), PDFArray)

    expect(matrix.asArray().map((value) => value.asNumber())).toEqual(expectedMatrix)
  })

  it('flattens and preserves filled text fields in the output', async () => {
    const value = 'Visible form value'
    const blob = await layoutPdf(await textFieldPdfFile(value))
    const result = await readPdf(blob)
    const embedded = embeddedPageForm(result)
    const resources = embedded.dict.lookup(PDFName.of('Resources'), PDFDict)
    const xObjects = resources.lookup(PDFName.of('XObject'), PDFDict)
    const appearance = result.context.lookup(xObjects.values()[0])
    const encodedValue = [...new TextEncoder().encode(value)]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()

    expect(result.getForm().getFields()).toHaveLength(0)
    expect(inflateSync(appearance.getContents()).toString('latin1')).toContain(`<${encodedValue}> Tj`)
  })

  it('reports when filled form fields cannot be flattened', async () => {
    const file = await pdfFile(1)
    const getForm = vi.spyOn(PDFDocument.prototype, 'getForm').mockReturnValue({
      getFields: () => [{}],
      flatten: () => {
        throw new Error('Flattening failed')
      },
    })

    try {
      await expect(layoutPdf(file)).rejects.toThrow('Could not preserve this PDF’s filled form values.')
    } finally {
      getForm.mockRestore()
    }
  })

  it('keeps a source page without a content stream as a blank cell', async () => {
    const blob = await layoutPdf(await pdfFile(2, { blankPage: 1 }), { perSheet: 1 })
    const result = await readPdf(blob)

    expect(result.getPages()).toHaveLength(2)
    expect(result.getPage(1).node.Contents()).toBeFalsy()
  })

  it('reports password-protected PDFs clearly', async () => {
    await expect(layoutPdf(fileFromBase64(ENCRYPTED_PDF_BASE64))).rejects.toThrow(
      'Password-protected PDFs are not supported.',
    )
  })

  it('reports damaged PDFs clearly', async () => {
    const file = { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }
    await expect(layoutPdf(file)).rejects.toThrow('The file could not be read and may be damaged.')
  })
})
