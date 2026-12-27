import { describe, expect, it } from 'vitest'
import { sanitizeOperationSettings } from './useOperationSettings.js'

describe('sanitizeOperationSettings', () => {
  const defaults = { quality: 0.7, format: 'keep', maxDimension: 0 }
  const validators = {
    quality: (value) => Number.isFinite(Number(value)) && Number(value) >= 0.1 && Number(value) <= 1,
    format: (value) => ['keep', 'jpeg', 'webp', 'png'].includes(value),
    maxDimension: (value) => [0, 800, 1280, 1920, 3840].includes(Number(value)),
  }

  it('restores valid saved settings', () => {
    expect(sanitizeOperationSettings(
      { quality: 0.85, format: 'webp', maxDimension: 1920 },
      defaults,
      validators,
    )).toEqual({ quality: 0.85, format: 'webp', maxDimension: 1920 })
  })

  it('preserves defaults for first use and missing settings', () => {
    expect(sanitizeOperationSettings(null, defaults, validators)).toEqual(defaults)
    expect(sanitizeOperationSettings({ format: 'png' }, defaults, validators))
      .toEqual({ quality: 0.7, format: 'png', maxDimension: 0 })
  })

  it('falls back safely when saved values are invalid', () => {
    expect(sanitizeOperationSettings(
      { quality: 5, format: 'exe', maxDimension: -1 },
      defaults,
      validators,
    )).toEqual(defaults)
  })

  it('ignores unknown keys and malformed top-level values', () => {
    expect(sanitizeOperationSettings(
      { quality: 0.5, unexpected: 'content' },
      defaults,
      validators,
    )).toEqual({ quality: 0.5, format: 'keep', maxDimension: 0 })
    expect(sanitizeOperationSettings('not settings', defaults, validators)).toEqual(defaults)
  })
})
