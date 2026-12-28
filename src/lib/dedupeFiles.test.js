import { describe, it, expect, vi } from 'vitest'
import { dedupeFiles, skippedNotice } from './dedupeFiles.js'

function file(name, content = 'x', type = 'application/octet-stream') {
  return new File([content], name, { type })
}

// Build two same-name/same-size files with different byte content.
function collidingPair(name, left, right) {
  const a = new File([left], name, { type: 'application/pdf' })
  const b = new File([right], name, { type: 'application/pdf' })
  // pad to equal length
  const size = Math.max(a.size, b.size)
  const pa = new File([left.padEnd(size, 'x')], name, { type: 'application/pdf' })
  const pb = new File([right.padEnd(size, 'y')], name, { type: 'application/pdf' })
  return [pa, pb]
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

  it('skips duplicates by name + size + identical content', async () => {
    const existing = [file('a.pdf', 'same-content')]
    const incoming = [file('a.pdf', 'same-content')]
    const { unique, skipped } = await dedupeFiles(existing, incoming)
    expect(unique).toHaveLength(0)
    expect(skipped).toBe(1)
  })

  it('accepts same filename and size but different content', async () => {
    const [a, b] = collidingPair('a.pdf', 'aaaa', 'bbbb')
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
    const [a, b] = collidingPair('a.pdf', 'payload', 'payload')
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

  it('handles a mixture of duplicates and unique files', async () => {
    const existing = [file('a.pdf', 'aaa')]
    const inc = [
      file('a.pdf', 'aaa'), // duplicate
      file('b.pdf', 'bbb'), // unique (different name)
      new File(['zzz'], 'a.pdf', { type: 'application/octet-stream' }), // same name, same size (3), different content
    ]
    const { unique, skipped } = await dedupeFiles(existing, inc)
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

  it('reuses the cached hash for the same File object across calls', async () => {
    const digestSpy = vi.spyOn(crypto.subtle, 'digest')

    // Two same-name/same-size files with different content force hashing both.
    const [a, b] = collidingPair('cached.pdf', 'aaa', 'bbb')
    expect(a.size).toBe(b.size)

    // First call: b collides with existing a → hash a and b, populate cache.
    const r1 = await dedupeFiles([a], [b])
    expect(r1.unique).toHaveLength(1)
    expect(r1.skipped).toBe(0)

    const callsAfterFirst = digestSpy.mock.calls.length

    // Second call: c is identical to a and collides with it. Only c is hashed;
    // a is served from the WeakMap cache (no extra digest call).
    const c = file('cached.pdf', 'aaa')
    expect(c.size).toBe(a.size)
    const r2 = await dedupeFiles([a], [c])
    expect(r2.skipped).toBe(1)

    expect(digestSpy.mock.calls.length).toBe(callsAfterFirst + 1)
    digestSpy.mockRestore()
  })

  it('re-evaluates against the latest list when membership changes while hashing is pending', async () => {
    const originalDigest = crypto.subtle.digest.bind(crypto.subtle)
    let resolveDigest
    const digestDeferred = new Promise((resolve) => {
      resolveDigest = resolve
    })
    const digestSpy = vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (algorithm, data) => {
      await digestDeferred
      return originalDigest(algorithm, data)
    })

    try {
      // Same filename and size, identical content -> a collision that forces
      // content hashing of both the existing file and the incoming file.
      const existing = [file('a.pdf', 'same-content')]
      const incoming = [file('a.pdf', 'same-content')]

      const promise = dedupeFiles(existing, incoming)

      // Hashing is deferred, so the promise must still be pending while the
      // digest is outstanding (proving inputs were snapshotted at call time).
      let settled = false
      promise.then(
        () => {
          settled = true
        },
        () => {
          settled = true
        },
      )
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(settled).toBe(false)

      // Simulate the file list changing while hashing is in flight: the
      // existing file is removed, so the latest list no longer collides with
      // the incoming file. Re-evaluating against the latest list must accept it.
      resolveDigest()
      const staleResult = await promise
      expect(staleResult.skipped).toBe(1)
      expect(staleResult.unique).toHaveLength(0)

      const latestResult = await dedupeFiles([], incoming)
      expect(latestResult.skipped).toBe(0)
      expect(latestResult.unique).toHaveLength(1)
      expect(latestResult.unique[0].name).toBe('a.pdf')
    } finally {
      digestSpy.mockRestore()
    }
  })

  it('throws when Web Crypto is unavailable', async () => {
    const original = globalThis.crypto
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true })
    try {
      const [a, b] = collidingPair('a.pdf', 'same', 'same')
      expect(a.size).toBe(b.size)
      await expect(dedupeFiles([a], [b])).rejects.toThrow(/Web Crypto|crypto\.subtle/i)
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
