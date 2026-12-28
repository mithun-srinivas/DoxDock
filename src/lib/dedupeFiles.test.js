import { describe, it, expect, vi } from 'vitest'
import { dedupeFiles, skippedNotice } from './dedupeFiles.js'

function file(name, content = 'x', type = 'application/octet-stream') {
  return new File([content], name, { type })
}

describe('dedupeFiles', () => {
  it('returns all incoming when nothing exists', async () => {
    const incoming = [file('a.pdf', 'one'), file('b.pdf', 'two')]
    const { unique, skipped } = await dedupeFiles([], incoming)
    expect(unique).toHaveLength(2)
    expect(skipped).toBe(0)
    expect(unique[0].name).toBe('a.pdf')
    expect(unique[1].name).toBe('b.pdf')
  })

  it('handles empty existing and incoming arrays', async () => {
    const { unique, skipped } = await dedupeFiles([], [])
    expect(unique).toHaveLength(0)
    expect(skipped).toBe(0)
  })

  it('accepts same filename and size but different content', async () => {
    const existing = [file('a.pdf', 'content-one')]
    const incoming = [file('a.pdf', 'content-two')]
    // force same size by padding? sizes differ here; test same-size via equal length
    const a = file('a.pdf', 'abc')
    const b = file('a.pdf', 'def') // different length -> different size, not a collision
    const { unique, skipped } = await dedupeFiles([a], [b])
    expect(unique).toHaveLength(1)
    expect(skipped).toBe(0)
  })

  it('detects same filename, size and identical content', async () => {
    const existing = [file('a.pdf', 'same-content')]
    const incoming = [file('a.pdf', 'same-content')]
    const { unique, skipped } = await dedupeFiles(existing, incoming)
    expect(unique).toHaveLength(0)
    expect(skipped).toBe(1)
  })

  it('accepts same filename and size but different content (true collision)', async () => {
    // Same byte length, different bytes -> same name+size key, different hash.
    const contentA = 'aaaa'
    const contentB = 'bbbb'
    // pad to equal length
    const a = new File([contentA.padEnd(8, 'x')], 'a.pdf', { type: 'application/pdf' })
    const b = new File([contentB.padEnd(8, 'y')], 'a.pdf', { type: 'application/pdf' })
    // ensure equal sizes
    expect(a.size).toBe(b.size)
    const { unique, skipped } = await dedupeFiles([a], [b])
    expect(unique).toHaveLength(1)
    expect(skipped).toBe(0)
  })

  it('deduplicates within the same batch', async () => {
    const incoming = [file('a.pdf', 'dup'), file('a.pdf', 'dup')]
    const { unique, skipped } = await dedupeFiles([], incoming)
    expect(unique).toHaveLength(1)
    expect(skipped).toBe(1)
  })

  it('detects duplicate content within a batch with same name+size', async () => {
    const x = 'payload'
    const a = new File([x.padEnd(10, '1')], 'a.pdf', { type: 'application/pdf' })
    const b = new File([x.padEnd(10, '1')], 'a.pdf', { type: 'application/pdf' })
    expect(a.size).toBe(b.size)
    const { unique, skipped } = await dedupeFiles([], [a, b])
    expect(unique).toHaveLength(1)
    expect(skipped).toBe(1)
  })

  it('detects duplicates already present in existing list', async () => {
    const existing = [file('a.pdf', 'same')]
    const incoming = [file('a.pdf', 'same')]
    const { unique, skipped } = await dedupeFiles(existing, incoming)
    expect(unique).toHaveLength(0)
    expect(skipped).toBe(1)
  })

  it('handles mixture of duplicates and unique files', async () => {
    const existing = [file('a.pdf', 'aaa')]
    const incoming = [
      file('a.pdf', 'aaa'), // dup
      file('b.pdf', 'bbb'), // unique
      file('a.pdf', 'zzz'), // same name but different content & size? size differs (3 vs 3 same length) -> collision by name+size only if same size
    ]
    // make the third have same size as existing 'aaa' (3 bytes) but different content
    const third = new File(['zzz'], 'a.pdf', { type: 'application/octet-stream' })
    const inc = [file('a.pdf', 'aaa'), file('b.pdf', 'bbb'), third]
    const { unique, skipped } = await dedupeFiles(existing, inc)
    // 'a.pdf'/'aaa' dup skipped; 'b.pdf' unique; 'a.pdf'/'zzz' same name+size (3) different hash -> accepted
    expect(skipped).toBe(1)
    expect(unique).toHaveLength(2)
    expect(unique.map((f) => f.name)).toEqual(['b.pdf', 'a.pdf'])
  })

  it('treats same name, different size as different (no hashing)', async () => {
    const existing = [file('a.pdf', 'x'.repeat(100))]
    const incoming = [file('a.pdf', 'y'.repeat(200))]
    const { unique, skipped } = await dedupeFiles(existing, incoming)
    expect(unique).toHaveLength(1)
    expect(skipped).toBe(0)
  })

  it('preserves input ordering', async () => {
    const incoming = [file('c.pdf', '3'), file('a.pdf', '1'), file('b.pdf', '2')]
    const { unique } = await dedupeFiles([], incoming)
    expect(unique.map((f) => f.name)).toEqual(['c.pdf', 'a.pdf', 'b.pdf'])
  })

  it('preserves existing behavior: identical content under different filenames accepted', async () => {
    const existing = [file('a.pdf', 'same')]
    const incoming = [file('b.pdf', 'same')]
    const { unique, skipped } = await dedupeFiles(existing, incoming)
    expect(unique).toHaveLength(1)
    expect(skipped).toBe(0)
  })

  it('reports correct skipped count for multiple duplicates', async () => {
    const existing = [file('a.pdf', 'x')]
    const incoming = [file('a.pdf', 'x'), file('a.pdf', 'x'), file('b.pdf', 'y')]
    const { unique, skipped } = await dedupeFiles(existing, incoming)
    expect(skipped).toBe(2)
    expect(unique).toHaveLength(1)
    expect(unique[0].name).toBe('b.pdf')
  })

  it('throws when Web Crypto is unavailable', async () => {
    const original = globalThis.crypto
    // remove subtle
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true })
    try {
      const a = new File(['same'], 'a.pdf', { type: 'application/pdf' })
      const b = new File(['same'], 'a.pdf', { type: 'application/pdf' })
      expect(a.size).toBe(b.size)
      await expect(dedupeFiles([a], [b])).rejects.toThrow(/Web Crypto|crypto.subtle/i)
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true })
    }
  })

  it('throws when file reading fails', async () => {
    const badFile = {
      name: 'bad.pdf',
      size: 10,
      arrayBuffer: async () => {
        throw new Error('read failed')
      },
    }
    const existing = [badFile]
    const incoming = [new File(['same'.padEnd(10, 'x')], 'bad.pdf', { type: 'application/pdf' })]
    // ensure same size
    // incoming size may differ; force by making incoming size 10 via content? skip size check by using same size value
    // Instead make both size 10
    const inc = new File(['1234567890'], 'bad.pdf', { type: 'application/pdf' })
    expect(inc.size).toBe(10)
    await expect(dedupeFiles([badFile], [inc])).rejects.toThrow(/Could not read|duplicate/i)
  })
})

describe('skippedNotice', () => {
  it('returns empty string when nothing skipped', () => {
    expect(skippedNotice(0)).toBe('')
  })

  it('formats singular', () => {
    expect(skippedNotice(1)).toBe('Skipped 1 file already added')
  })

  it('formats plural', () => {
    expect(skippedNotice(3)).toBe('Skipped 3 files already added')
  })
})
