import { useEffect, useRef, useState } from 'react'
import { canvasToBlob } from '../../lib/imageCanvas.js'
import { renderPage } from '../organize-pdf/render.js'

function PageThumbnail({ pdf, index }) {
  const [url, setUrl] = useState(null)

  useEffect(() => {
    let active = true
    let objectUrl
    renderPage(pdf, index, 0, 192, ({ canvas }) => canvasToBlob(canvas, 'jpeg', 0.7))
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch((error) => {
        // A page preview failure should still let the page button navigate.
        if (active) console.warn('Could not render PDF thumbnail.', error)
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [pdf, index])

  return url && <img src={url} alt="" draggable={false} className="h-full w-full object-contain" />
}

function PageButton({ pdf, index, current, tabStop, onFocus, onSelect }) {
  const buttonRef = useRef(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const button = buttonRef.current
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(button)
    return () => observer.disconnect()
  }, [])

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={`Go to page ${index + 1}`}
      aria-current={current ? 'page' : undefined}
      tabIndex={tabStop ? 0 : -1}
      onFocus={onFocus}
      onClick={() => onSelect(index)}
      className={
        'flex w-20 shrink-0 flex-col items-center gap-1 rounded-lg border p-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 sm:w-full ' +
        (current
          ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-slate-800 dark:text-brand-300'
          : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300')
      }
    >
      <span className="block h-20 w-full overflow-hidden rounded bg-slate-100 dark:bg-slate-700">
        {visible && <PageThumbnail pdf={pdf} index={index} />}
      </span>
      <span>{index + 1}</span>
    </button>
  )
}

export default function PageThumbRail({ pdf, pageIndex, onSelect }) {
  const [focusedIndex, setFocusedIndex] = useState(null)

  const moveFocus = (event) => {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key]
    if (!step) return
    const buttons = event.currentTarget.querySelectorAll('button')
    const index = focusedIndex ?? pageIndex
    event.preventDefault()
    buttons[Math.max(0, Math.min(buttons.length - 1, index + step))].focus()
  }

  return (
    <nav
      aria-label="Page thumbnails"
      className="flex min-w-0 gap-2 overflow-x-auto rounded-xl border border-slate-200 p-2 dark:border-slate-700 sm:max-h-[28rem] sm:self-start sm:flex-col sm:overflow-y-auto"
      onKeyDown={moveFocus}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedIndex(null)
      }}
    >
      {Array.from({ length: pdf.numPages }, (_, index) => (
        <PageButton
          key={index}
          pdf={pdf}
          index={index}
          current={index === pageIndex}
          tabStop={index === (focusedIndex ?? pageIndex)}
          onFocus={() => setFocusedIndex(index)}
          onSelect={onSelect}
        />
      ))}
    </nav>
  )
}
