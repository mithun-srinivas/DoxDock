import { describe, expect, it } from 'vitest'
import { PDFDocument, degrees, StandardFonts } from 'pdf-lib'
import { buildFromOrder } from './helpers.js'

async function pdfFile(sizes) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const [index, size] of sizes.entries()) {
    const page = doc.addPage(size)
    page.drawText(`Page ${index + 1}`, { x: 12, y: 12, size: 10, font })
  }
  const bytes = await doc.save()
  return {
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
}

async function readPages(blob) {
  const doc = await PDFDocument.load(await blob.arrayBuffer())
  return doc.getPages().map((page) => ({
    size: page.getSize(),
    rotation: page.getRotation().angle,
    hasContents: page.node.Contents() != null,
  }))
}

describe('buildFromOrder', () => {
  it('rotates only the selected page and preserves the rotation in the exported PDF', async () => {
    const file = await pdfFile([
      [100, 150],
      [120, 160],
      [140, 170],
    ])

    const blob = await buildFromOrder(file, [
      { pageIndex: 0, rotation: 0 },
      { pageIndex: 1, rotation: 90 },
      { pageIndex: 2, rotation: 0 },
    ])

    expect(blob.type).toBe('application/pdf')
    expect((await readPages(blob)).map((page) => page.rotation)).toEqual([0, 90, 0])
  })

  it('applies repeated quarter-turns as a cumulative rotation', async () => {
    const file = await pdfFile([[100, 150]])
    const blob = await buildFromOrder(file, [{ pageIndex: 0, rotation: 180 }])

    expect((await readPages(blob))[0].rotation).toBe(180)
  })

  it('duplicates the selected page after the original without losing its contents', async () => {
    const file = await pdfFile([
      [100, 150],
      [120, 160],
      [140, 170],
    ])
    const blob = await buildFromOrder(file, [
      { pageIndex: 0, rotation: 0 },
      { pageIndex: 1, rotation: 0 },
      { pageIndex: 1, rotation: 0 },
      { pageIndex: 2, rotation: 0 },
    ])

    expect(await readPages(blob)).toEqual([
      { size: { width: 100, height: 150 }, rotation: 0, hasContents: true },
      { size: { width: 120, height: 160 }, rotation: 0, hasContents: true },
      { size: { width: 120, height: 160 }, rotation: 0, hasContents: true },
      { size: { width: 140, height: 170 }, rotation: 0, hasContents: true },
    ])
  })

  it('keeps each duplicated page rotation independent', async () => {
    const file = await pdfFile([
      [100, 150],
      [120, 160],
    ])
    const blob = await buildFromOrder(file, [
      { pageIndex: 0, rotation: 90 },
      { pageIndex: 0, rotation: 180 },
      { pageIndex: 1, rotation: 0 },
    ])

    expect((await readPages(blob)).map((page) => page.rotation)).toEqual([90, 180, 0])
  })

  it('preserves source rotations and adds each duplicate rotation independently', async () => {
    const file = await pdfFile([
      [100, 150],
      [120, 160],
    ])
    const source = await PDFDocument.load(await file.arrayBuffer())
    source.getPage(0).setRotation(degrees(270))
    const bytes = await source.save()
    const rotatedFile = {
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    }
    const blob = await buildFromOrder(rotatedFile, [
      { pageIndex: 0, rotation: 90 },
      { pageIndex: 0, rotation: 0 },
      { pageIndex: 1, rotation: 0 },
    ])

    expect((await readPages(blob)).map((page) => page.rotation)).toEqual([0, 270, 0])
  })

  it('rejects an empty arrangement, invalid indexes, and invalid rotations', async () => {
    const file = await pdfFile([[100, 150]])

    await expect(buildFromOrder(file, [])).rejects.toThrow('keep at least one')
    await expect(buildFromOrder(file, [{ pageIndex: 1, rotation: 0 }])).rejects.toThrow(
      'selection is invalid',
    )
    await expect(buildFromOrder(file, [{ pageIndex: 0, rotation: 45 }])).rejects.toThrow('multiple of 90')
  })

  it('surfaces PDF parsing errors', async () => {
    const file = { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }

    await expect(buildFromOrder(file, [{ pageIndex: 0, rotation: 0 }])).rejects.toThrow()
  })
})
