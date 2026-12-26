import { useRef, useState } from 'react'

const DIRECTIONS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

function move(annotation, dx, dy, endpoint, { widthPt, heightPt }) {
  // Limit the whole gesture so ink keeps its shape at the page edges.
  const points = annotation.points ?? [
    { x: annotation.x1, y: annotation.y1 },
    { x: annotation.x2, y: annotation.y2 },
  ]
  const moving = endpoint ? [points[endpoint - 1]] : points
  for (const { x, y } of moving) {
    dx = Math.max(-x, Math.min(widthPt - x, dx))
    dy = Math.max(-y, Math.min(heightPt - y, dy))
  }
  if (!dx && !dy) return null

  if (endpoint === 1) return { x1: annotation.x1 + dx, y1: annotation.y1 + dy }
  if (endpoint === 2) return { x2: annotation.x2 + dx, y2: annotation.y2 + dy }
  if (annotation.type === 'draw') {
    return { points: annotation.points.map(({ x, y }) => ({ x: x + dx, y: y + dy })) }
  }
  return {
    x1: annotation.x1 + dx,
    y1: annotation.y1 + dy,
    x2: annotation.x2 + dx,
    y2: annotation.y2 + dy,
  }
}

export default function StrokeAnnotation({ annotation, dims, selectTool, selected, onSelect, onCommit }) {
  const { scale } = dims
  const drag = useRef(null)
  const [preview, setPreview] = useState(null)
  const line = annotation.type === 'line'
  const shape = { ...annotation, ...preview }

  const start = (event) => {
    if (!selectTool || event.button !== 0 || drag.current) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const endpoint = Number(event.target.dataset.endpoint ?? 0)
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, endpoint }
    onSelect(annotation.id)
  }

  const pointerMove = (event) => {
    const gesture = drag.current
    const dx = (event.clientX - gesture.x) / scale
    const dy = (event.clientY - gesture.y) / scale
    return move(annotation, dx, dy, gesture.endpoint, dims)
  }

  const update = (event) => {
    if (drag.current?.pointerId !== event.pointerId) return
    setPreview(pointerMove(event))
  }

  const finish = (event) => {
    if (drag.current?.pointerId !== event.pointerId) return
    const patch = event.type === 'pointerup' ? pointerMove(event) : null
    drag.current = null
    setPreview(null)
    if (patch) onCommit(annotation.id, patch)
  }

  const keyMove = (event) => {
    const direction = DIRECTIONS[event.key]
    if (!selectTool || drag.current || !direction || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    event.stopPropagation()
    const step = event.shiftKey ? 10 : 1
    const endpoint = Number(event.target.dataset.endpoint ?? 0)
    onSelect(annotation.id)
    const patch = move(annotation, direction[0] * step, direction[1] * step, endpoint, dims)
    if (patch) onCommit(annotation.id, patch)
  }

  const geometry = line
    ? { x1: shape.x1 * scale, y1: shape.y1 * scale, x2: shape.x2 * scale, y2: shape.y2 * scale }
    : { points: shape.points.map(({ x, y }) => `${x * scale},${y * scale}`).join(' ') }
  const Tag = line ? 'line' : 'polyline'

  return (
    <g
      role="group"
      aria-label={line ? 'Move line with arrow keys' : 'Move ink stroke with arrow keys'}
      tabIndex={selectTool ? 0 : undefined}
      onFocus={() => selectTool && onSelect(annotation.id)}
      onKeyDown={keyMove}
      onPointerDown={start}
      onPointerMove={update}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
    >
      <Tag
        {...geometry}
        fill="none"
        stroke={annotation.color}
        strokeWidth={annotation.width * scale}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={selected ? 0.7 : 1}
      />
      {selectTool && (
        <Tag
          {...geometry}
          aria-hidden="true"
          fill="none"
          stroke="transparent"
          strokeWidth={Math.max(12, annotation.width * scale)}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ pointerEvents: 'stroke', cursor: 'move' }}
        />
      )}
      {selectTool &&
        selected &&
        line &&
        [1, 2].map((endpoint) => (
          <circle
            key={endpoint}
            role="group"
            aria-label={
              endpoint === 1 ? 'Adjust line start with arrow keys' : 'Adjust line end with arrow keys'
            }
            tabIndex={0}
            cx={endpoint === 1 ? geometry.x1 : geometry.x2}
            cy={endpoint === 1 ? geometry.y1 : geometry.y2}
            r={6}
            fill="white"
            stroke="#2563eb"
            strokeWidth={2}
            style={{ pointerEvents: 'all', cursor: 'grab' }}
            data-endpoint={endpoint}
          />
        ))}
    </g>
  )
}
