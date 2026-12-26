import { describe, expect, it, vi } from 'vitest'
import { compressToTarget } from './target.js'

describe('compressToTarget', () => {
  it('finds the closest tested result at or below the target', async () => {
    const compressAt = vi.fn(async ({ dpi }) => ({ size: dpi * 10 }))

    const result = await compressToTarget(1300, compressAt)

    expect(result.size).toBeLessThanOrEqual(1300)
    expect(result.size).toBeGreaterThan(1200)
    expect(result.size).toBe(
      Math.max(...compressAt.mock.calls.map(([{ dpi }]) => dpi * 10).filter((size) => size <= 1300)),
    )
    expect(result.blob.size).toBe(result.size)
    expect(result.reachedTarget).toBe(true)
    expect(result.attempts).toBe(6)
    expect(compressAt).toHaveBeenCalledTimes(6)
  })

  it('returns the smallest tested result when the target is unreachable', async () => {
    const compressAt = vi.fn(async ({ dpi }) => ({ size: dpi * 10 }))

    const result = await compressToTarget(500, compressAt)

    expect(result.size).toBe(720)
    expect(result.reachedTarget).toBe(false)
    expect(result.targetBytes).toBe(500)
  })

  it('rejects invalid targets without starting compression', async () => {
    const compressAt = vi.fn()

    await expect(compressToTarget(0, compressAt)).rejects.toThrow('Target size must be greater than zero.')
    expect(compressAt).not.toHaveBeenCalled()
  })
})
