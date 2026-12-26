import { describe, it, expect } from 'vitest'
import { shapeLayout } from './helpers.js'

describe('shapeLayout', () => {
  it('takes the centred square of a wide image for a circle', () => {
    expect(shapeLayout(400, 200, 'circle')).toEqual({
      x: 100,
      y: 0,
      width: 200,
      height: 200,
      radius: 100,
    })
  })

  it('takes the centred square of a tall image for a circle', () => {
    expect(shapeLayout(200, 401, 'circle')).toMatchObject({ x: 0, y: 100, width: 200 })
  })

  it('keeps the whole image for rounded corners', () => {
    expect(shapeLayout(400, 200, 'rounded', 50)).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 200,
      radius: 50,
    })
  })

  it('limits the roundness to 0-100', () => {
    expect(shapeLayout(400, 200, 'rounded', -5).radius).toBe(0)
    expect(shapeLayout(400, 200, 'rounded', 500).radius).toBe(100)
  })
})
