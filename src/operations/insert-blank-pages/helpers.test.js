import { describe, it, expect } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import { insertPositions, insertBlankPages } from './helpers.js'

async function makeFile() {
  const doc = await PDFDocument.create()
  doc.addPage([200, 300])
  doc.addPage([400, 500]).setRotation(degrees(90))
  const bytes = await doc.save()
  return { arrayBuffer: async () => bytes }
}

async function run(opts) {
  const blob = await insertBlankPages(await makeFile(), opts)
  const doc = await PDFDocument.load(await blob.arrayBuffer())
  return doc.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight()), p.getRotation().angle])
}

describe('insertPositions', () => {
  it('handles every position type', () => {
    expect(insertPositions(5, { position: 'start' })).toEqual([0])
    expect(insertPositions(5, { position: 'end' })).toEqual([5])
    expect(insertPositions(5, { position: 'after', pages: '3, 1,3' })).toEqual([1, 3])
    expect(insertPositions(6, { position: 'every', every: 2 })).toEqual([2, 4])
  })

  it('rejects invalid input', () => {
    for (const pages of ['', '0', '6', 'a', '1,,2']) {
      expect(() => insertPositions(5, { position: 'after', pages })).toThrow()
    }
    expect(() => insertPositions(5, { position: 'every', every: 0 })).toThrow()
    expect(() => insertPositions(2, { position: 'every', every: 2 })).toThrow()
  })
})

describe('insertBlankPages', () => {
  it('matches the neighbouring page size and rotation', async () => {
    expect(await run({ position: 'start' })).toEqual([[200, 300, 0], [200, 300, 0], [400, 500, 90]])
    expect(await run({ position: 'end' })).toEqual([[200, 300, 0], [400, 500, 90], [400, 500, 90]])
  })

  it('supports a fixed A4 size', async () => {
    expect((await run({ position: 'after', pages: '1', size: 'a4' }))[1]).toEqual([595, 842, 0])
  })
})
