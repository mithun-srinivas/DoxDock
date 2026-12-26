import { useEffect, useRef, useState } from 'react'
import {
  appendAnnotationPoint,
  createAnnotation,
  createAnnotationId,
  drawAnnotations,
  findAnnotationAtPoint,
  getAnnotationBounds,
  moveAnnotation,
  normalizePoint,
  resizeAnnotation,
  setAnnotationEndPoint,
} from './helpers.js'

export default function AnnotatorCanvas({
  imageUrl,
  natural,
  annotations,
  onChange,
  tool,
  color,
  strokeWidth,
  fontSize,
  text,
  selectedId,
  onSelect,
}) {
  const canvasRef = useRef(null)
  const activePointer = useRef(null)
  const gestureRef = useRef(null)
  const draftRef = useRef(null)
  const [draft, setDraft] = useState(null)

  const updateDraft = (next) => {
    draftRef.current = next
    setDraft(next)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !natural?.width || !natural?.height) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, natural.width, natural.height)

    let visibleAnnotations = annotations

    if ((gestureRef.current?.kind === 'move' || gestureRef.current?.kind === 'resize') && draft) {
      visibleAnnotations = annotations.map((annotation) =>
        annotation.id === gestureRef.current.annotation.id ? draft : annotation,
      )
    } else if (draft) {
      visibleAnnotations = [...annotations, draft]
    }

    drawAnnotations(ctx, visibleAnnotations, natural.width, natural.height)

    const selected = visibleAnnotations.find((annotation) => annotation.id === selectedId)
    const bounds = getAnnotationBounds(selected)

    if (bounds) {
      const x = bounds.x * natural.width
      const y = bounds.y * natural.height
      const width = bounds.width * natural.width
      const height = bounds.height * natural.height
      const handleSize = Math.max(6, Math.min(12, natural.width / 150))

      ctx.save()
      ctx.strokeStyle = '#2563eb'
      ctx.lineWidth = Math.max(1, natural.width / 1000)
      ctx.setLineDash([6, 4])
      ctx.strokeRect(x, y, width, height)
      ctx.setLineDash([])
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#2563eb'

      for (const [handleX, handleY] of [
        [x, y],
        [x + width, y],
        [x, y + height],
        [x + width, y + height],
      ]) {
        ctx.fillRect(handleX - handleSize / 2, handleY - handleSize / 2, handleSize, handleSize)
        ctx.strokeRect(handleX - handleSize / 2, handleY - handleSize / 2, handleSize, handleSize)
      }

      ctx.restore()
    }
  }, [annotations, draft, natural, selectedId])

  const getPoint = (event) => {
    const canvas = canvasRef.current
    if (!canvas) return null

    return normalizePoint(event.clientX, event.clientY, canvas.getBoundingClientRect())
  }

  const getResizeHandle = (point) => {
    if (!selectedId || !natural?.width || !natural?.height) return null

    const selected = annotations.find((annotation) => annotation.id === selectedId)
    const bounds = getAnnotationBounds(selected)
    if (!bounds) return null

    const corners = [
      ['top-left', bounds.x, bounds.y],
      ['top-right', bounds.x + bounds.width, bounds.y],
      ['bottom-left', bounds.x, bounds.y + bounds.height],
      ['bottom-right', bounds.x + bounds.width, bounds.y + bounds.height],
    ]

    return (
      corners.find(([, x, y]) => {
        const dx = (point.x - x) * natural.width
        const dy = (point.y - y) * natural.height
        return Math.hypot(dx, dy) <= 12
      })?.[0] ?? null
    )
  }

  const handlePointerDown = (event) => {
    if (event.button !== 0 || activePointer.current !== null) return

    const point = getPoint(event)
    if (!point) return

    if (tool === 'select') {
      event.preventDefault()

      const handle = getResizeHandle(point)
      const selected = annotations.find((item) => item.id === selectedId)

      if (handle && selected) {
        activePointer.current = event.pointerId
        gestureRef.current = {
          kind: 'resize',
          annotation: selected,
          handle,
        }
        event.currentTarget.setPointerCapture(event.pointerId)
        return
      }

      const id = findAnnotationAtPoint(annotations, point)
      onSelect(id)

      if (id === null) return

      const annotation = annotations.find((item) => item.id === id)
      if (!annotation) return

      activePointer.current = event.pointerId
      gestureRef.current = {
        kind: 'move',
        annotation,
        startPoint: point,
      }
      event.currentTarget.setPointerCapture(event.pointerId)
      return
    }

    event.preventDefault()

    if (tool === 'text') {
      if (!text.trim()) return

      const annotation = createAnnotation('text', point, {
        id: createAnnotationId(),
        color,
        strokeWidth,
        fontSize,
        text: text.trim(),
      })

      onChange([...annotations, annotation])
      return
    }

    const annotation = createAnnotation(tool, point, {
      id: createAnnotationId(),
      color,
      strokeWidth,
      fontSize,
    })

    activePointer.current = event.pointerId
    gestureRef.current = { kind: 'draw' }
    event.currentTarget.setPointerCapture(event.pointerId)
    updateDraft(annotation)
  }

  const handlePointerMove = (event) => {
    if (activePointer.current !== event.pointerId) return

    const point = getPoint(event)
    if (!point) return

    const gesture = gestureRef.current

    if (gesture?.kind === 'move') {
      updateDraft(
        moveAnnotation(gesture.annotation, {
          x: point.x - gesture.startPoint.x,
          y: point.y - gesture.startPoint.y,
        }),
      )
      return
    }

    if (gesture?.kind === 'resize') {
      updateDraft(resizeAnnotation(gesture.annotation, gesture.handle, point))
      return
    }

    const current = draftRef.current
    if (!current) return

    if (current.type === 'pen' || current.type === 'highlighter') {
      updateDraft(appendAnnotationPoint(current, point))
    } else if (current.type === 'rectangle' || current.type === 'arrow') {
      updateDraft(setAnnotationEndPoint(current, point))
    }
  }

  const finishPointer = (event) => {
    if (activePointer.current !== event.pointerId) return

    const gesture = gestureRef.current
    const point = getPoint(event)
    let completed = draftRef.current

    if (gesture?.kind === 'move') {
      if (point) {
        completed = moveAnnotation(gesture.annotation, {
          x: point.x - gesture.startPoint.x,
          y: point.y - gesture.startPoint.y,
        })
      }
    } else if (gesture?.kind === 'resize') {
      if (point) {
        completed = resizeAnnotation(gesture.annotation, gesture.handle, point)
      }
    }

    if (completed && gesture?.kind !== 'draw') {
      onChange(
        annotations.map((annotation) => (annotation.id === gesture.annotation.id ? completed : annotation)),
      )
    } else if (completed) {
      if (point && (completed.type === 'pen' || completed.type === 'highlighter')) {
        completed = appendAnnotationPoint(completed, point)
      } else if (point && (completed.type === 'rectangle' || completed.type === 'arrow')) {
        completed = setAnnotationEndPoint(completed, point)
      }

      onChange([...annotations, completed])
    }

    activePointer.current = null
    gestureRef.current = null
    updateDraft(null)

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const cancelPointer = (event) => {
    if (activePointer.current !== event.pointerId) return

    activePointer.current = null
    gestureRef.current = null
    updateDraft(null)

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <div className="relative inline-block max-w-full touch-none select-none overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-950">
      <img
        src={imageUrl}
        alt="Image being annotated"
        draggable={false}
        className="block max-h-[32rem] max-w-full"
      />

      <canvas
        ref={canvasRef}
        width={natural.width}
        height={natural.height}
        aria-label="Annotation drawing surface. Use the selected tool to draw or select annotations."
        className="absolute inset-0 h-full w-full touch-none"
        style={{
          cursor: tool === 'text' ? 'text' : tool === 'select' ? 'move' : 'crosshair',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={cancelPointer}
      />
    </div>
  )
}
