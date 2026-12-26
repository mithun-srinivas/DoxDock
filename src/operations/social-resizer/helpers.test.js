
import { describe, it, expect } from 'vitest'
import {
  SOCIAL_PRESETS,
  calculateFit,
  calculateFill,
} from './helpers.js'

describe('Social Resizer helpers', () => {
  it('contains at least 8 presets', () => {
    expect(SOCIAL_PRESETS.length).toBeGreaterThanOrEqual(8)
  })

  it('calculates Fit dimensions without cropping', () => {
    const result = calculateFit(1000, 500, 500, 500)

    expect(result.width).toBe(500)
    expect(result.height).toBe(250)
    expect(result.x).toBe(0)
    expect(result.y).toBe(125)
  })

  it('calculates Fill crop dimensions', () => {
    const result = calculateFill(1000, 500, 500, 500)

    expect(result.width).toBe(500)
    expect(result.height).toBe(500)
    expect(result.x).toBe(250)
    expect(result.y).toBe(0)
  })
})
