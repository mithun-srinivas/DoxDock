import { decode, dimsOf, canvasToBlob } from '../../lib/imageCanvas.js'
import { outName } from '../../lib/imageFormat.js'
import { shapeLayout } from './helpers.js'

// Draws only inside the chosen shape. Everything outside stays transparent.
export async function cropShape(file, shape, percent) {
  const bitmap = await decode(file)
  const source = dimsOf(bitmap)
  const { x, y, width, height, radius } = shapeLayout(source.width, source.height, shape, percent)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  // A rectangle with four arcs. With a full radius on a square, it is a circle.
  ctx.beginPath()
  ctx.moveTo(radius, 0)
  ctx.arcTo(width, 0, width, height, radius)
  ctx.arcTo(width, height, 0, height, radius)
  ctx.arcTo(0, height, 0, 0, radius)
  ctx.arcTo(0, 0, width, 0, radius)
  ctx.closePath()
  ctx.clip()

  ctx.drawImage(bitmap, x, y, width, height, 0, 0, width, height)
  bitmap.close?.()

  // PNG keeps transparency; JPEG would not.
  const blob = await canvasToBlob(canvas, 'png')
  return { blob, filename: outName(file.name, 'png', `-${shape}`), width, height }
}
