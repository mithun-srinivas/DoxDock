import { canvasToBlob, dimsOf, drawToCanvas } from '../../lib/imageCanvas.js'

export const ANNOTATION_TYPES = Object.freeze(['pen', 'rectangle', 'arrow', 'text', 'highlighter'])

export const DEFAULT_ANNOTATION_COLOR = '#e53935'
export const DEFAULT_STROKE_WIDTH = 4
export const DEFAULT_FONT_SIZE = 24

const MAX_STROKE_WIDTH = 100
const MAX_FONT_SIZE = 200

function isValidPoint(point) {
  return (
    point &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= 0 &&
    point.x <= 1 &&
    point.y >= 0 &&
    point.y <= 1
  )
}

/**
 * Convert pointer coordinates into normalized image coordinates.
 * Coordinates remain independent of the displayed preview dimensions.
 */
export function normalizePoint(clientX, clientY, rect) {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY) ||
    !rect ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top)
  ) {
    throw new Error('Cannot determine the image position.')
  }

  return {
    x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
  }
}

/**
 * Create a validated annotation using normalized coordinates.
 *
 * The caller supplies a stable ID, normally generated with crypto.randomUUID().
 */
export function createAnnotation(type, point, options = {}) {
  if (!ANNOTATION_TYPES.includes(type)) {
    throw new Error('Unsupported annotation type.')
  }

  if (!isValidPoint(point)) {
    throw new Error('Annotation coordinates must be between 0 and 1.')
  }

  const color = options.color ?? DEFAULT_ANNOTATION_COLOR
  const strokeWidth = Number(options.strokeWidth ?? DEFAULT_STROKE_WIDTH)
  const fontSize = Number(options.fontSize ?? DEFAULT_FONT_SIZE)
  const text = options.text ?? ''

  if (typeof color !== 'string' || !color.trim()) {
    throw new Error('Choose a valid annotation color.')
  }

  if (!Number.isFinite(strokeWidth) || strokeWidth <= 0 || strokeWidth > MAX_STROKE_WIDTH) {
    throw new Error(`Stroke width must be between 0 and ${MAX_STROKE_WIDTH}.`)
  }

  if (!Number.isFinite(fontSize) || fontSize <= 0 || fontSize > MAX_FONT_SIZE) {
    throw new Error(`Font size must be between 0 and ${MAX_FONT_SIZE}.`)
  }

  if (typeof text !== 'string') {
    throw new Error('Annotation text must be a string.')
  }

  return {
    id: options.id ?? null,
    type,
    points: [{ x: point.x, y: point.y }],
    color,
    strokeWidth,
    fontSize,
    text,
  }
}

/**
 * Append a point to a freehand annotation without mutating the original.
 */
export function appendAnnotationPoint(annotation, point) {
  if (!annotation || !['pen', 'highlighter'].includes(annotation.type)) {
    throw new Error('Points can only be added to freehand annotations.')
  }

  if (!isValidPoint(point)) {
    throw new Error('Annotation coordinates must be between 0 and 1.')
  }

  return {
    ...annotation,
    points: [...annotation.points, { x: point.x, y: point.y }],
  }
}

/**
 * Return the normalized bounding rectangle of an annotation.
 */
export function getAnnotationBounds(annotation) {
  if (!annotation?.points?.length || !annotation.points.every(isValidPoint)) {
    return null
  }

  if (annotation.type === 'text') {
    const lines = String(annotation.text || '').split('\\n')
    const fontSize = annotation.fontSize || DEFAULT_FONT_SIZE
    const width = Math.max(
      0.04,
      Math.min(0.8, (Math.max(...lines.map((line) => line.length), 1) * fontSize) / 1600),
    )
    const height = Math.max(0.025, (lines.length * fontSize) / 1000)
    const start = annotation.points[0]

    return {
      x: start.x,
      y: start.y,
      width: Math.min(width, 1 - start.x),
      height: Math.min(height, 1 - start.y),
    }
  }

  const xs = annotation.points.map((point) => point.x)
  const ys = annotation.points.map((point) => point.y)

  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const right = Math.max(...xs)
  const bottom = Math.max(...ys)

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  }
}

/**
 * Return the squared distance from a point to a line segment.
 */
function distanceToSegmentSquared(point, start, end) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy

  if (lengthSquared === 0) {
    const px = point.x - start.x
    const py = point.y - start.y
    return px * px + py * py
  }

  const projection = Math.max(
    0,
    Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared),
  )
  const nearestX = start.x + projection * dx
  const nearestY = start.y + projection * dy
  const px = point.x - nearestX
  const py = point.y - nearestY

  return px * px + py * py
}

/**
 * Check whether a normalized point hits an annotation.
 * Tolerance is expressed in normalized image coordinates.
 */
export function hitTestAnnotation(annotation, point, tolerance = 0.015) {
  if (!isValidPoint(point) || !annotation?.points?.length || !annotation.points.every(isValidPoint)) {
    return false
  }

  const threshold = Math.max(0, tolerance + (annotation.strokeWidth || DEFAULT_STROKE_WIDTH) / 2000)
  const thresholdSquared = threshold * threshold

  if (annotation.type === 'rectangle') {
    const bounds = getAnnotationBounds(annotation)
    if (!bounds || annotation.points.length < 2) return false

    const corners = [
      { x: bounds.x, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
      { x: bounds.x, y: bounds.y + bounds.height },
    ]

    return corners.some((corner, index) => {
      const next = corners[(index + 1) % corners.length]
      return distanceToSegmentSquared(point, corner, next) <= thresholdSquared
    })
  }

  if (annotation.type === 'text') {
    const start = annotation.points[0]
    const lines = String(annotation.text || '').split('\n')
    const width = Math.max(
      0.04,
      Math.min(
        0.8,
        (Math.max(...lines.map((line) => line.length), 1) * (annotation.fontSize || DEFAULT_FONT_SIZE)) /
          1600,
      ),
    )
    const height = Math.max(0.025, (lines.length * (annotation.fontSize || DEFAULT_FONT_SIZE)) / 1000)

    return (
      point.x >= start.x - tolerance &&
      point.x <= Math.min(1, start.x + width) + tolerance &&
      point.y >= start.y - tolerance &&
      point.y <= Math.min(1, start.y + height) + tolerance
    )
  }

  for (let index = 1; index < annotation.points.length; index += 1) {
    if (
      distanceToSegmentSquared(point, annotation.points[index - 1], annotation.points[index]) <=
      thresholdSquared
    ) {
      return true
    }
  }

  if (annotation.points.length === 1) {
    return distanceToSegmentSquared(point, annotation.points[0], annotation.points[0]) <= thresholdSquared
  }

  return false
}

/**
 * Find the topmost annotation under a point.
 */
export function findAnnotationAtPoint(annotations, point, tolerance = 0.015) {
  if (!Array.isArray(annotations)) return null

  for (let index = annotations.length - 1; index >= 0; index -= 1) {
    if (hitTestAnnotation(annotations[index], point, tolerance)) {
      return annotations[index].id ?? index
    }
  }

  return null
}

/**
 * Move every point by a normalized offset while keeping the annotation in bounds.
 */
export function moveAnnotation(annotation, delta) {
  if (
    !annotation?.points?.length ||
    !annotation.points.every(isValidPoint) ||
    !Number.isFinite(delta?.x) ||
    !Number.isFinite(delta?.y)
  ) {
    throw new Error('A valid annotation and movement offset are required.')
  }

  const bounds = getAnnotationBounds(annotation)
  const minX = -bounds.x
  const maxX = 1 - (bounds.x + bounds.width)
  const minY = -bounds.y
  const maxY = 1 - (bounds.y + bounds.height)
  const dx = Math.max(minX, Math.min(maxX, delta.x))
  const dy = Math.max(minY, Math.min(maxY, delta.y))

  return {
    ...annotation,
    points: annotation.points.map((point) => ({
      x: point.x + dx,
      y: point.y + dy,
    })),
  }
}

/**
 * Resize a multi-point annotation from one of its four corners.
 * The opposite corner remains anchored and all points stay within the image.
 */
export function resizeAnnotation(annotation, handle, point) {
  const handles = ['top-left', 'top-right', 'bottom-left', 'bottom-right']

  if (
    !annotation?.points?.length ||
    !annotation.points.every(isValidPoint) ||
    !handles.includes(handle) ||
    !point ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y)
  ) {
    throw new Error('A valid annotation, resize handle, and point are required.')
  }

  const bounds = getAnnotationBounds(annotation)
  const minSize = 0.002

  if (!bounds || bounds.width < minSize || bounds.height < minSize) {
    throw new Error('This annotation does not have enough area to resize.')
  }

  const left = handle.includes('left')
  const top = handle.includes('top')
  const anchorX = left ? bounds.x + bounds.width : bounds.x
  const anchorY = top ? bounds.y + bounds.height : bounds.y

  const draggedX = left
    ? Math.max(0, Math.min(anchorX - minSize, point.x))
    : Math.min(1, Math.max(anchorX + minSize, point.x))
  const draggedY = top
    ? Math.max(0, Math.min(anchorY - minSize, point.y))
    : Math.min(1, Math.max(anchorY + minSize, point.y))

  const newLeft = Math.min(anchorX, draggedX)
  const newTop = Math.min(anchorY, draggedY)
  const newWidth = Math.abs(draggedX - anchorX)
  const newHeight = Math.abs(draggedY - anchorY)

  const resized = {
    ...annotation,
    points: annotation.points.map((original) => ({
      x: newLeft + ((original.x - bounds.x) / bounds.width) * newWidth,
      y: newTop + ((original.y - bounds.y) / bounds.height) * newHeight,
    })),
  }

  if (annotation.type === 'text') {
    const scale = Math.min(newWidth / bounds.width, newHeight / bounds.height)
    resized.fontSize = Math.max(
      1,
      Math.min(MAX_FONT_SIZE, (annotation.fontSize || DEFAULT_FONT_SIZE) * scale),
    )
  }

  return resized
}

/**
 * Generate a unique annotation ID.
 */
export function createAnnotationId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }

  return `annotation-${Date.now()}-${
    globalThis.crypto?.getRandomValues
      ? Array.from(globalThis.crypto.getRandomValues(new Uint32Array(2)))
          .map((value) => value.toString(16))
          .join('')
      : 'fallback'
  }`
}

/**
 * Set the endpoint of a rectangle or arrow without mutating the original.
 */
export function setAnnotationEndPoint(annotation, point) {
  if (!annotation || !['rectangle', 'arrow'].includes(annotation.type)) {
    throw new Error('Endpoints can only be set on rectangle and arrow annotations.')
  }

  if (!isValidPoint(point)) {
    throw new Error('Annotation coordinates must be between 0 and 1.')
  }

  return {
    ...annotation,
    points: [annotation.points[0], { x: point.x, y: point.y }],
  }
}

/**
 * Draw one annotation onto a canvas context.
 *
 * Stroke width and font size are relative to a 1,000-pixel image width,
 * keeping their proportions consistent between preview and export.
 */
export function drawAnnotation(ctx, annotation, width, height) {
  if (
    !ctx ||
    !annotation ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !annotation.points?.length ||
    !annotation.points.every(isValidPoint)
  ) {
    return
  }

  const points = annotation.points.map((point) => ({
    x: point.x * width,
    y: point.y * height,
  }))

  const start = points[0]
  const end = points[1]
  const lineWidth = Math.max(1, ((annotation.strokeWidth || DEFAULT_STROKE_WIDTH) * width) / 1000)

  ctx.save()
  ctx.strokeStyle = annotation.color || DEFAULT_ANNOTATION_COLOR
  ctx.fillStyle = annotation.color || DEFAULT_ANNOTATION_COLOR
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (annotation.type === 'pen' || annotation.type === 'highlighter') {
    if (annotation.type === 'highlighter') {
      ctx.globalAlpha = 0.35
      ctx.lineWidth = Math.max(lineWidth * 3, lineWidth)
    }

    ctx.beginPath()
    ctx.moveTo(start.x, start.y)

    if (points.length === 1) {
      ctx.arc(start.x, start.y, ctx.lineWidth / 2, 0, Math.PI * 2)
      ctx.fill()
    } else {
      for (const point of points.slice(1)) {
        ctx.lineTo(point.x, point.y)
      }
      ctx.stroke()
    }
  } else if (annotation.type === 'rectangle' && end) {
    ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y)
  } else if (annotation.type === 'arrow' && end) {
    const angle = Math.atan2(end.y - start.y, end.x - start.x)
    const headLength = Math.max(lineWidth * 4, width * 0.012)
    const spread = Math.PI / 6

    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.lineTo(end.x, end.y)
    ctx.moveTo(end.x - headLength * Math.cos(angle - spread), end.y - headLength * Math.sin(angle - spread))
    ctx.lineTo(end.x, end.y)
    ctx.lineTo(end.x - headLength * Math.cos(angle + spread), end.y - headLength * Math.sin(angle + spread))
    ctx.stroke()
  } else if (annotation.type === 'text' && annotation.text) {
    const fontSize = Math.max(1, ((annotation.fontSize || DEFAULT_FONT_SIZE) * width) / 1000)
    const lines = annotation.text.split('\n')

    ctx.font = `600 ${fontSize}px sans-serif`
    ctx.textBaseline = 'top'

    lines.forEach((line, index) => {
      const y = start.y + index * fontSize * 1.2

      if (y < height) {
        ctx.fillText(line, start.x, y, Math.max(0, width - start.x))
      }
    })
  }

  ctx.restore()
}

/**
 * Draw an ordered collection of annotations.
 */
export function drawAnnotations(ctx, annotations, width, height) {
  if (!Array.isArray(annotations)) {
    return
  }

  for (const annotation of annotations) {
    drawAnnotation(ctx, annotation, width, height)
  }
}

/**
 * Render the original image and annotations into a full-resolution PNG.
 * The supplied bitmap is never modified.
 */
export async function renderAnnotatedImage(bitmap, annotations = []) {
  if (!bitmap) {
    throw new Error('An image is required for export.')
  }

  const { width, height } = dimsOf(bitmap)

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('The image has invalid dimensions.')
  }

  const canvas = drawToCanvas(bitmap, { width, height })
  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error('Could not create an export canvas.')
  }

  drawAnnotations(ctx, annotations, width, height)

  return canvasToBlob(canvas, 'png')
}
