import { expect, it, vi } from 'vitest'
import { analyzePixels, groupPages, detectPages } from './detection.js'
import * as render from './render.js'

function pixels(background, mark = background) {
  const data = new Uint8ClampedArray(4000).fill(background)
  data[0] = mark
  return data
}

it('recognizes white and noisy near-white scans', () => {
  expect(analyzePixels(pixels(255), 'normal').blank).toBe(true)
  expect(analyzePixels(pixels(250, 248), 'normal').blank).toBe(true)
})
it('preserves faint and isolated marks', () => {
  expect(analyzePixels(pixels(255, 243), 'normal').blank).toBe(false)
  expect(analyzePixels(pixels(255, 0), 'high').blank).toBe(false)
})
it('adjusts the near-white cutoff', () => {
  expect(analyzePixels(pixels(245), 'normal').blank).toBe(false)
  expect(analyzePixels(pixels(245), 'high').blank).toBe(true)
})
it('groups identical pixels but keeps a one-channel difference', () => {
  const a = analyzePixels(pixels(255, 10), 'normal')
  const b = analyzePixels(pixels(255, 11), 'normal')
  expect(groupPages([a, b, a])).toEqual({ blanks: [], duplicates: [[0, 2]], selected: [2] })
})
it('keeps one page in all-blank and single-page documents', () => {
  const blank = { blank: true }
  expect(groupPages([blank]).selected).toEqual([])
  expect(groupPages([blank, blank, blank]).selected).toEqual([1, 2])
})

it('discards a scan cancelled while the last page is rendering', async () => {
  const controller = new AbortController()
  const load = vi.spyOn(render, 'withPdf').mockImplementation((_, process) => process({}))
  const page = vi.spyOn(render, 'renderPage').mockImplementation(async () => {
    controller.abort()
    return { blank: true }
  })
  try {
    const items = [{ pageIndex: 0, rotation: 0 }]
    await expect(detectPages({}, items, 'normal', vi.fn(), controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
  } finally {
    page.mockRestore()
    load.mockRestore()
  }
})
