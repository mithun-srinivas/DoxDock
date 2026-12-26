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
        if (active) console.warn('Could not render PDF thumbnail.', error)
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [pdf, index])

  return url && <img src={url} alt="" draggable={false} className="h-full w-full object-contain" />
}

export default function PageThumbRail({ pdf, pageIndex, onSelect }) {
  const railRef = useRef(null)
  const [visiblePages, setVisiblePages] = useState(new Set())

  useEffect(() => {
    const rail = railRef.current
    const observer = new IntersectionObserver(
      (entries) => {
        setVisiblePages((previous) => {
          const visible = new Set(previous)
          for (const entry of entries) {
            const index = Number(entry.target.dataset.index)
            if (entry.isIntersecting) visible.add(index)
            else visible.delete(index)
          }
          return visible
        })
      },
      { root: rail },
    )
    for (const button of rail.children) observer.observe(button)
    return () => observer.disconnect()
  }, [pdf])

  useEffect(() => {
    // Keep Prev/Next in sync without scrolling the editor itself.
    const rail = railRef.current
    const page = rail.children[pageIndex]
    const bounds = rail.getBoundingClientRect()
    const rect = page.getBoundingClientRect()
    rail.scrollBy({
      top: Math.min(0, rect.top - bounds.top) + Math.max(0, rect.bottom - bounds.bottom),
      left: Math.min(0, rect.left - bounds.left) + Math.max(0, rect.right - bounds.right),
    })
  }, [pageIndex])

  const moveFocus = (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return
    const { key, target } = event
    if (key === 'ArrowUp' || key === 'ArrowLeft') {
      event.preventDefault()
      target.previousElementSibling?.focus()
    } else if (key === 'ArrowDown' || key === 'ArrowRight') {
      event.preventDefault()
      target.nextElementSibling?.focus()
    }
  }

  return (
    <nav
      ref={railRef}
      aria-label="Page thumbnails"
      className="flex min-w-0 gap-2 overflow-x-auto rounded-xl border border-slate-200 p-2 dark:border-slate-700 sm:max-h-[28rem] sm:self-start sm:flex-col sm:overflow-y-auto"
      onKeyDown={moveFocus}
    >
      {Array.from({ length: pdf.numPages }, (_, index) => (
        <button
          key={index}
          type="button"
          data-index={index}
          aria-label={`Go to page ${index + 1}`}
          aria-current={index === pageIndex ? 'page' : undefined}
          tabIndex={index === pageIndex ? 0 : -1}
          onClick={() => onSelect(index)}
          className={
            'flex w-20 shrink-0 flex-col items-center gap-1 rounded-lg border p-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 sm:w-full ' +
            (index === pageIndex
              ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-slate-800 dark:text-brand-300'
              : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300')
          }
        >
          <span className="block h-20 w-full overflow-hidden rounded bg-slate-100 dark:bg-slate-700">
            {visiblePages.has(index) && <PageThumbnail pdf={pdf} index={index} />}
          </span>
          <span>{index + 1}</span>
        </button>
      ))}
    </nav>
  )
}
