import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/imageCanvas.js', () => ({
  canvasToBlob: vi.fn(),
  dimsOf: vi.fn(),
  drawToCanvas: vi.fn(),
}))

import { canvasToBlob, dimsOf, drawToCanvas } from '../../lib/imageCanvas.js'
import {
  ANNOTATION_TYPES,
  appendAnnotationPoint,
  createAnnotation,
  createAnnotationId,
  drawAnnotation,
  drawAnnotations,
  DEFAULT_ANNOTATION_COLOR,
  DEFAULT_FONT_SIZE,
  DEFAULT_STROKE_WIDTH,
  getAnnotationBounds,
  findAnnotationAtPoint,
  hitTestAnnotation,
  moveAnnotation,
  resizeAnnotation,
  normalizePoint,
  renderAnnotatedImage,
  setAnnotationEndPoint,
} from './helpers.js'

describe('image annotator helpers', () => {
  describe('normalizePoint', () => {
    const rect = {
      left: 100,
      top: 50,
      width: 400,
      height: 200,
    }

    it('converts pointer coordinates into normalized image coordinates', () => {
      expect(normalizePoint(300, 150, rect)).toEqual({ x: 0.5, y: 0.5 })
    })

    it('clamps points outside the image boundaries', () => {
      expect(normalizePoint(50, 25, rect)).toEqual({ x: 0, y: 0 })
      expect(normalizePoint(600, 300, rect)).toEqual({ x: 1, y: 1 })
    })

    it('rejects invalid pointer coordinates and rectangles', () => {
      expect(() => normalizePoint(NaN, 100, rect)).toThrow('Cannot determine the image position.')
      expect(() => normalizePoint(100, 100, null)).toThrow('Cannot determine the image position.')
      expect(() => normalizePoint(100, 100, { ...rect, width: 0 })).toThrow(
        'Cannot determine the image position.',
      )
    })
  })

  describe('createAnnotation', () => {
    const point = { x: 0.25, y: 0.75 }

    it.each(ANNOTATION_TYPES)('creates a %s annotation', (type) => {
      const annotation = createAnnotation(type, point, { id: 'test-1' })

      expect(annotation).toEqual({
        id: 'test-1',
        type,
        points: [point],
        color: DEFAULT_ANNOTATION_COLOR,
        strokeWidth: DEFAULT_STROKE_WIDTH,
        fontSize: DEFAULT_FONT_SIZE,
        text: '',
      })
    })

    it('supports custom annotation settings', () => {
      expect(
        createAnnotation('text', point, {
          id: 'label-1',
          color: '#00ff00',
          strokeWidth: 6,
          fontSize: 32,
          text: 'Important',
        }),
      ).toMatchObject({
        id: 'label-1',
        color: '#00ff00',
        strokeWidth: 6,
        fontSize: 32,
        text: 'Important',
      })
    })

    it('rejects unsupported annotation types', () => {
      expect(() => createAnnotation('circle', point)).toThrow('Unsupported annotation type.')
    })

    it('rejects invalid normalized coordinates', () => {
      expect(() => createAnnotation('pen', { x: -0.1, y: 0.5 })).toThrow(
        'Annotation coordinates must be between 0 and 1.',
      )
      expect(() => createAnnotation('pen', { x: 0.5, y: NaN })).toThrow(
        'Annotation coordinates must be between 0 and 1.',
      )
    })

    it('rejects invalid colors and drawing settings', () => {
      expect(() => createAnnotation('pen', point, { color: ' ' })).toThrow('Choose a valid annotation color.')
      expect(() => createAnnotation('pen', point, { strokeWidth: 101 })).toThrow(
        'Stroke width must be between 0 and 100.',
      )
      expect(() => createAnnotation('text', point, { fontSize: 201 })).toThrow(
        'Font size must be between 0 and 200.',
      )
      expect(() => createAnnotation('text', point, { text: 123 })).toThrow(
        'Annotation text must be a string.',
      )
    })
  })

  describe('appendAnnotationPoint', () => {
    it('adds a point to a freehand annotation without mutating it', () => {
      const original = createAnnotation('pen', { x: 0.1, y: 0.2 })
      const updated = appendAnnotationPoint(original, { x: 0.3, y: 0.4 })

      expect(updated.points).toHaveLength(2)
      expect(original.points).toHaveLength(1)
      expect(updated).not.toBe(original)
      expect(updated.points).not.toBe(original.points)
    })

    it('supports highlighter strokes', () => {
      const annotation = createAnnotation('highlighter', {
        x: 0.1,
        y: 0.2,
      })

      expect(appendAnnotationPoint(annotation, { x: 0.3, y: 0.4 }).points).toHaveLength(2)
    })

    it('rejects non-freehand annotations', () => {
      const annotation = createAnnotation('rectangle', {
        x: 0.1,
        y: 0.2,
      })

      expect(() => appendAnnotationPoint(annotation, { x: 0.3, y: 0.4 })).toThrow(
        'Points can only be added to freehand annotations.',
      )
    })
  })

  describe('getAnnotationBounds', () => {
    it('calculates the bounding rectangle of an annotation', () => {
      const annotation = {
        points: [
          { x: 0.2, y: 0.3 },
          { x: 0.8, y: 0.9 },
          { x: 0.4, y: 0.5 },
        ],
      }

      expect(getAnnotationBounds(annotation)).toEqual({
        x: 0.2,
        y: 0.3,
        width: 0.6000000000000001,
        height: 0.6000000000000001,
      })
    })

    it('returns null for missing or invalid points', () => {
      expect(getAnnotationBounds(null)).toBeNull()
      expect(getAnnotationBounds({ points: [] })).toBeNull()
      expect(getAnnotationBounds({ points: [{ x: 2, y: 0.5 }] })).toBeNull()
    })
  })
})

describe('additional annotation helpers', () => {
  describe('createAnnotationId', () => {
    it('generates a non-empty unique ID', () => {
      const first = createAnnotationId()
      const second = createAnnotationId()

      expect(first).toEqual(expect.any(String))
      expect(first.length).toBeGreaterThan(0)
      expect(second).not.toBe(first)
    })
  })

  describe('setAnnotationEndPoint', () => {
    it.each(['rectangle', 'arrow'])('sets the endpoint of a %s', (type) => {
      const original = createAnnotation(type, { x: 0.1, y: 0.2 })
      const updated = setAnnotationEndPoint(original, { x: 0.8, y: 0.9 })

      expect(updated.points).toEqual([
        { x: 0.1, y: 0.2 },
        { x: 0.8, y: 0.9 },
      ])
      expect(original.points).toHaveLength(1)
      expect(updated).not.toBe(original)
    })

    it('rejects annotation types that do not use endpoints', () => {
      const annotation = createAnnotation('pen', { x: 0.1, y: 0.2 })

      expect(() => setAnnotationEndPoint(annotation, { x: 0.5, y: 0.5 })).toThrow(
        'Endpoints can only be set on rectangle and arrow annotations.',
      )
    })

    it('rejects invalid endpoint coordinates', () => {
      const annotation = createAnnotation('rectangle', { x: 0.1, y: 0.2 })

      expect(() => setAnnotationEndPoint(annotation, { x: 1.5, y: 0.5 })).toThrow(
        'Annotation coordinates must be between 0 and 1.',
      )
    })
  })
})

describe('canvas annotation rendering', () => {
  function createMockContext() {
    return {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      set strokeStyle(value) {
        this._strokeStyle = value
      },
      get strokeStyle() {
        return this._strokeStyle
      },
      set fillStyle(value) {
        this._fillStyle = value
      },
      get fillStyle() {
        return this._fillStyle
      },
    }
  }

  it('draws a freehand pen stroke using normalized coordinates', () => {
    const ctx = createMockContext()
    const annotation = createAnnotation('pen', { x: 0.1, y: 0.2 })
    const updated = appendAnnotationPoint(annotation, { x: 0.5, y: 0.6 })

    drawAnnotation(ctx, updated, 1000, 500)

    expect(ctx.moveTo).toHaveBeenCalledWith(100, 100)
    expect(ctx.lineTo).toHaveBeenCalledWith(500, 300)
    expect(ctx.stroke).toHaveBeenCalledOnce()
    expect(ctx.restore).toHaveBeenCalledOnce()
  })

  it('draws a highlighter with reduced opacity', () => {
    const ctx = createMockContext()
    const annotation = createAnnotation('highlighter', { x: 0.1, y: 0.2 })
    const updated = appendAnnotationPoint(annotation, { x: 0.5, y: 0.6 })

    drawAnnotation(ctx, updated, 1000, 500)

    expect(ctx.globalAlpha).toBe(0.35)
    expect(ctx.stroke).toHaveBeenCalledOnce()
    expect(ctx.restore).toHaveBeenCalledOnce()
  })

  it('draws a rectangle between its two endpoints', () => {
    const ctx = createMockContext()
    const annotation = setAnnotationEndPoint(createAnnotation('rectangle', { x: 0.2, y: 0.3 }), {
      x: 0.8,
      y: 0.9,
    })

    drawAnnotation(ctx, annotation, 1000, 500)

    expect(ctx.strokeRect).toHaveBeenCalledWith(200, 150, 600, 300)
  })

  it('draws an arrow with a line and arrowhead', () => {
    const ctx = createMockContext()
    const annotation = setAnnotationEndPoint(createAnnotation('arrow', { x: 0.1, y: 0.2 }), {
      x: 0.8,
      y: 0.7,
    })

    drawAnnotation(ctx, annotation, 1000, 500)

    expect(ctx.moveTo).toHaveBeenCalled()
    expect(ctx.lineTo).toHaveBeenCalled()
    expect(ctx.stroke).toHaveBeenCalledOnce()
  })

  it('draws multiline text at the specified position', () => {
    const ctx = createMockContext()
    const annotation = createAnnotation(
      'text',
      { x: 0.1, y: 0.2 },
      {
        text: 'First line\nSecond line',
      },
    )

    drawAnnotation(ctx, annotation, 1000, 500)

    expect(ctx.fillText).toHaveBeenCalledTimes(2)
    expect(ctx.fillText).toHaveBeenNthCalledWith(1, 'First line', 100, 100, 900)
    expect(ctx.fillText).toHaveBeenNthCalledWith(2, 'Second line', 100, 128.8, 900)
  })

  it('draws annotations in their original order', () => {
    const ctx = createMockContext()
    const annotations = [
      createAnnotation('text', { x: 0.1, y: 0.1 }, { text: 'Label' }),
      setAnnotationEndPoint(createAnnotation('rectangle', { x: 0.2, y: 0.2 }), { x: 0.8, y: 0.8 }),
    ]

    drawAnnotations(ctx, annotations, 1000, 500)

    expect(ctx.fillText).toHaveBeenCalledOnce()
    expect(ctx.strokeRect).toHaveBeenCalledOnce()
  })

  it('ignores invalid canvas dimensions and annotation coordinates', () => {
    const ctx = createMockContext()

    drawAnnotation(ctx, createAnnotation('pen', { x: 0.1, y: 0.2 }), 0, 500)
    drawAnnotation(ctx, { points: [{ x: 2, y: 0.5 }] }, 1000, 500)

    expect(ctx.save).not.toHaveBeenCalled()
    expect(ctx.stroke).not.toHaveBeenCalled()
  })
})

describe('renderAnnotatedImage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects a missing image', async () => {
    await expect(renderAnnotatedImage(null)).rejects.toThrow('An image is required for export.')
  })

  it('rejects images with invalid dimensions', async () => {
    dimsOf.mockReturnValue({ width: 0, height: 900 })

    await expect(renderAnnotatedImage({})).rejects.toThrow('The image has invalid dimensions.')

    expect(drawToCanvas).not.toHaveBeenCalled()
  })

  it('renders annotations at the original image dimensions and encodes PNG', async () => {
    const bitmap = { width: 1600, height: 900 }
    const blob = new Blob(['annotated image'], { type: 'image/png' })
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      strokeRect: vi.fn(),
    }
    const canvas = {
      getContext: vi.fn().mockReturnValue(ctx),
    }

    dimsOf.mockReturnValue({ width: 1600, height: 900 })
    drawToCanvas.mockReturnValue(canvas)
    canvasToBlob.mockResolvedValue(blob)

    const rectangle = setAnnotationEndPoint(createAnnotation('rectangle', { x: 0.1, y: 0.2 }), {
      x: 0.8,
      y: 0.9,
    })

    const result = await renderAnnotatedImage(bitmap, [rectangle])

    expect(drawToCanvas).toHaveBeenCalledWith(bitmap, {
      width: 1600,
      height: 900,
    })
    expect(ctx.strokeRect).toHaveBeenCalledWith(160, 180, 1120, 630)
    expect(canvasToBlob).toHaveBeenCalledWith(canvas, 'png')
    expect(result).toBe(blob)
  })

  it('rejects when the export canvas context is unavailable', async () => {
    dimsOf.mockReturnValue({ width: 800, height: 600 })
    drawToCanvas.mockReturnValue({
      getContext: vi.fn().mockReturnValue(null),
    })

    await expect(renderAnnotatedImage({ width: 800, height: 600 })).rejects.toThrow(
      'Could not create an export canvas.',
    )

    expect(canvasToBlob).not.toHaveBeenCalled()
  })
})

describe('annotation selection and movement helpers', () => {
  describe('hitTestAnnotation', () => {
    it('detects a point near a rectangle outline', () => {
      const rectangle = setAnnotationEndPoint(createAnnotation('rectangle', { x: 0.2, y: 0.2 }), {
        x: 0.8,
        y: 0.8,
      })

      expect(hitTestAnnotation(rectangle, { x: 0.5, y: 0.2 })).toBe(true)
    })

    it('does not select a rectangle from a point inside its outline', () => {
      const rectangle = setAnnotationEndPoint(createAnnotation('rectangle', { x: 0.2, y: 0.2 }), {
        x: 0.8,
        y: 0.8,
      })

      expect(hitTestAnnotation(rectangle, { x: 0.5, y: 0.5 })).toBe(false)
    })

    it('detects points near a freehand stroke', () => {
      const pen = appendAnnotationPoint(createAnnotation('pen', { x: 0.2, y: 0.2 }), { x: 0.8, y: 0.8 })

      expect(hitTestAnnotation(pen, { x: 0.5, y: 0.505 })).toBe(true)
      expect(hitTestAnnotation(pen, { x: 0.5, y: 0.7 })).toBe(false)
    })

    it('detects points near an arrow shaft', () => {
      const arrow = setAnnotationEndPoint(createAnnotation('arrow', { x: 0.2, y: 0.2 }), { x: 0.8, y: 0.8 })

      expect(hitTestAnnotation(arrow, { x: 0.5, y: 0.5 })).toBe(true)
    })

    it('detects text within its estimated text bounds', () => {
      const label = createAnnotation('text', { x: 0.2, y: 0.2 }, { text: 'Label' })

      expect(hitTestAnnotation(label, { x: 0.24, y: 0.21 })).toBe(true)
      expect(hitTestAnnotation(label, { x: 0.8, y: 0.8 })).toBe(false)
    })

    it('rejects invalid points and annotations', () => {
      expect(hitTestAnnotation(null, { x: 0.5, y: 0.5 })).toBe(false)
      expect(hitTestAnnotation(createAnnotation('pen', { x: 0.2, y: 0.2 }), null)).toBe(false)
    })
  })

  describe('findAnnotationAtPoint', () => {
    it('returns the topmost matching annotation ID', () => {
      const first = appendAnnotationPoint(createAnnotation('pen', { x: 0.2, y: 0.5 }, { id: 'first' }), {
        x: 0.8,
        y: 0.5,
      })
      const second = appendAnnotationPoint(createAnnotation('pen', { x: 0.2, y: 0.5 }, { id: 'second' }), {
        x: 0.8,
        y: 0.5,
      })

      expect(findAnnotationAtPoint([first, second], { x: 0.5, y: 0.5 })).toBe('second')
    })

    it('returns null when no annotation matches', () => {
      expect(findAnnotationAtPoint([], { x: 0.5, y: 0.5 })).toBeNull()
      expect(findAnnotationAtPoint(null, { x: 0.5, y: 0.5 })).toBeNull()
    })
  })

  describe('resizeAnnotation', () => {
    const annotation = {
      id: 'shape-1',
      type: 'rectangle',
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.6, y: 0.6 },
      ],
      color: '#e53935',
      strokeWidth: 4,
    }

    it('resizes from the bottom-right while keeping the opposite corner fixed', () => {
      const resized = resizeAnnotation(annotation, 'bottom-right', { x: 0.8, y: 0.9 })

      expect(resized.points[0]).toEqual({ x: 0.2, y: 0.2 })
      expect(resized.points[1].x).toBeCloseTo(0.8)
      expect(resized.points[1].y).toBeCloseTo(0.9)
      expect(annotation.points[1]).toEqual({ x: 0.6, y: 0.6 })
    })

    it('resizes from the top-left corner', () => {
      const resized = resizeAnnotation(annotation, 'top-left', { x: 0.1, y: 0.1 })

      expect(resized.points[0]).toEqual({ x: 0.1, y: 0.1 })
      expect(resized.points[1]).toEqual({ x: 0.6, y: 0.6 })
    })

    it('scales every point in a freehand annotation', () => {
      const stroke = {
        ...annotation,
        type: 'pen',
        points: [
          { x: 0.2, y: 0.2 },
          { x: 0.4, y: 0.3 },
          { x: 0.6, y: 0.6 },
        ],
      }

      const resized = resizeAnnotation(stroke, 'bottom-right', { x: 0.8, y: 0.8 })

      expect(resized.points).toHaveLength(3)
      expect(resized.points[0].x).toBeCloseTo(0.2)
      expect(resized.points[0].y).toBeCloseTo(0.2)
      expect(resized.points[1].x).toBeCloseTo(0.5)
      expect(resized.points[1].y).toBeCloseTo(0.35)
      expect(resized.points[2].x).toBeCloseTo(0.8)
      expect(resized.points[2].y).toBeCloseTo(0.8)
    })

    it('clamps the dragged corner to image boundaries', () => {
      const resized = resizeAnnotation(annotation, 'bottom-right', { x: 2, y: 2 })

      expect(resized.points[1]).toEqual({ x: 1, y: 1 })
    })

    it('rejects invalid handles, points, and zero-area annotations', () => {
      expect(() => resizeAnnotation(annotation, 'middle', { x: 0.8, y: 0.8 })).toThrow()
      expect(resizeAnnotation(annotation, 'bottom-right', { x: 2, y: 0.8 }).points[1].x).toBe(1)
      expect(() =>
        resizeAnnotation({ ...annotation, points: [{ x: 0.2, y: 0.2 }] }, 'bottom-right', { x: 0.8, y: 0.8 }),
      ).toThrow()
    })
  })

  describe('moveAnnotation', () => {
    it('moves every annotation point by the requested offset', () => {
      const annotation = appendAnnotationPoint(createAnnotation('pen', { x: 0.2, y: 0.3 }), {
        x: 0.4,
        y: 0.5,
      })

      const moved = moveAnnotation(annotation, { x: 0.1, y: -0.1 })

      expect(moved.points).toEqual([
        { x: 0.30000000000000004, y: 0.19999999999999998 },
        { x: 0.5, y: 0.4 },
      ])
      expect(annotation.points).toEqual([
        { x: 0.2, y: 0.3 },
        { x: 0.4, y: 0.5 },
      ])
    })

    it('allows movement in every direction', () => {
      const annotation = appendAnnotationPoint(createAnnotation('pen', { x: 0.3, y: 0.3 }), {
        x: 0.5,
        y: 0.5,
      })

      expect(moveAnnotation(annotation, { x: 0.1, y: 0.1 }).points[0]).toEqual({
        x: 0.4,
        y: 0.4,
      })
      expect(moveAnnotation(annotation, { x: -0.1, y: -0.1 }).points[0]).toEqual({
        x: 0.19999999999999998,
        y: 0.19999999999999998,
      })
    })

    it('clamps movement to keep the annotation inside the image', () => {
      const annotation = appendAnnotationPoint(createAnnotation('pen', { x: 0.8, y: 0.8 }), {
        x: 0.9,
        y: 0.9,
      })

      expect(moveAnnotation(annotation, { x: 0.5, y: 0.5 }).points).toEqual([
        { x: 0.9, y: 0.9 },
        { x: 1, y: 1 },
      ])
      expect(moveAnnotation(annotation, { x: -1, y: -1 }).points).toEqual([
        { x: 0, y: 0 },
        { x: 0.09999999999999998, y: 0.09999999999999998 },
      ])
    })

    it('rejects invalid movement arguments', () => {
      expect(() => moveAnnotation(null, { x: 0.1, y: 0.1 })).toThrow(
        'A valid annotation and movement offset are required.',
      )
      expect(() => moveAnnotation(createAnnotation('pen', { x: 0.2, y: 0.2 }), { x: NaN, y: 0 })).toThrow(
        'A valid annotation and movement offset are required.',
      )
    })
  })
})
