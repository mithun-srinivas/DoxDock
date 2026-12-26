// Pure geometry for shape cropping: no canvas, so it is easy to test.

/**
 * Work out which part of the image to keep and how round its corners are.
 * @param {number} width image width in pixels
 * @param {number} height image height in pixels
 * @param {'circle'|'rounded'} shape
 * @param {number} percent corner roundness, 0 (square) to 100 (fully round)
 */
export function shapeLayout(width, height, shape, percent = 20) {
  const short = Math.min(width, height)

  if (shape === 'circle') {
    // Keep the largest centred square; a radius of half its side makes a circle.
    return {
      x: Math.floor((width - short) / 2),
      y: Math.floor((height - short) / 2),
      width: short,
      height: short,
      radius: short / 2,
    }
  }

  const safe = Math.min(100, Math.max(0, Number(percent) || 0))
  return { x: 0, y: 0, width, height, radius: (short / 2) * (safe / 100) }
}
