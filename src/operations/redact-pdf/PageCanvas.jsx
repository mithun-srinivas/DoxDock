import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/Icon.jsx'

// Minimum drag size in display pixels before a box is accepted.
const MIN_PX = 6

/**
 * Renders one PDF page (via an already-rendered blob URL or canvas) and lets the
 * user drag redaction boxes on it.  Boxes are stored in PDF-point coordinates
 * (origin bottom-left) so helpers.js can use them directly with pdf-lib.
 *
 * Props
 *   pageUrl      string  ObjectURL of a rendered-page JPEG/PNG (from renderPage)
 *   ptWidth      number  Page width in PDF points
 *   ptHeight     number  Page height in PDF points
 *   boxes        Array<{x,y,w,h}>  Existing boxes in point coords
 *   onChange     (boxes) => void
 */
export default function PageCanvas({ pageUrl, ptWidth, ptHeight, boxes, onChange }) {
  const imgRef = useRef(null)
  const drag = useRef(null)
  const [draft, setDraft] = useState(null)

  // Convert a pointer event to PDF-point coordinates.
  // PDF points: origin bottom-left; canvas display: origin top-left.
  const toPt = (e) => {
    const rect = imgRef.current.getBoundingClientRect()
    const scaleX = ptWidth / rect.width
    const scaleY = ptHeight / rect.height
    const displayX = e.clientX - rect.left
    const displayY = e.clientY - rect.top
    return {
      x: displayX * scaleX,
      // flip y: PDF bottom-left origin
      y: ptHeight - displayY * scaleY,
    }
  }

  const boxFrom = (a, b) => {
    const x = Math.max(0, Math.min(a.x, b.x))
    const y = Math.max(0, Math.min(a.y, b.y))
    const w = Math.min(Math.abs(b.x - a.x), ptWidth - x)
    const h = Math.min(Math.abs(b.y - a.y), ptHeight - y)
    return { x, y, w, h }
  }

  const onDown = (e) => {
    e.preventDefault()
    const start = toPt(e)
    drag.current = start
    setDraft({ ...start, w: 0, h: 0 })
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const onMove = (e) => {
    if (!drag.current) return
    setDraft(boxFrom(drag.current, toPt(e)))
  }

  const onUp = (e) => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    const start = drag.current
    drag.current = null
    setDraft(null)
    if (!start) return
    const rect = imgRef.current?.getBoundingClientRect()
    if (!rect) return
    const box = boxFrom(start, toPt(e))
    // Reject tiny clicks using display-pixel threshold converted to points.
    const minPtX = (MIN_PX / rect.width) * ptWidth
    const minPtY = (MIN_PX / rect.height) * ptHeight
    if (box.w < minPtX || box.h < minPtY) return
    onChange([...boxes, round(box)])
  }

  const remove = (index) => (e) => {
    e.preventDefault()
    e.stopPropagation()
    onChange(boxes.filter((_, i) => i !== index))
  }

  // Percentage helpers for overlay positioning (display space uses top-left origin).
  const pctX = (ptX) => `${(ptX / ptWidth) * 100}%`
  const pctY = (ptY) => `${((ptHeight - ptY - (draft?.h ?? 0)) / ptHeight) * 100}%`

  // For a box {x, y, w, h} in PDF points (bottom-left origin), compute CSS
  // position for the overlay div (top-left origin).
  const overlayStyle = (b) => ({
    left: `${(b.x / ptWidth) * 100}%`,
    // top = distance from image top to the box's TOP edge
    // box top edge in PDF coords = b.y + b.h
    top: `${((ptHeight - b.y - b.h) / ptHeight) * 100}%`,
    width: `${(b.w / ptWidth) * 100}%`,
    height: `${(b.h / ptHeight) * 100}%`,
  })

  return (
    <div className="relative inline-block max-w-full touch-none select-none">
      <img
        ref={imgRef}
        src={pageUrl}
        alt="PDF page"
        onPointerDown={onDown}
        className="block max-h-[32rem] max-w-full cursor-crosshair border border-slate-200 dark:border-slate-700 shadow-sm"
        draggable={false}
      />

      {boxes.map((b, i) => (
        <div
          key={`${i}-${b.x}-${b.y}`}
          className="absolute bg-black border-2 border-red-500"
          style={overlayStyle(b)}
        >
          <button
            type="button"
            onPointerDown={remove(i)}
            title={`Remove box ${i + 1}`}
            className="absolute -right-2.5 -top-2.5 grid h-5 w-5 place-items-center rounded-full border border-slate-400 bg-white text-slate-700 shadow z-10"
          >
            <Icon name="x" className="h-3 w-3" />
          </button>
        </div>
      ))}

      {draft && draft.w > 0 && draft.h > 0 && (
        <div
          className="pointer-events-none absolute border-2 border-dashed border-red-400 bg-red-900/30"
          style={overlayStyle(draft)}
        />
      )}
    </div>
  )
}

function round(b) {
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }
}
