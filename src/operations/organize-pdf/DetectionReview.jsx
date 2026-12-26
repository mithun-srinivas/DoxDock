import { useState, useRef, useEffect } from 'react'
import { useJob } from '../../hooks/useJob.js'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Thumbnail from './Thumbnail.jsx'
import { detectPages } from './detection.js'

export default function DetectionReview({ file, items, thumbs, onConfirm }) {
  const [sensitivity, setSensitivity] = useState('normal')
  const [selected, setSelected] = useState(new Set())
  const { run, running, progress, error, result, reset } = useJob()
  const controller = useRef(null)
  useEffect(
    () => () => {
      controller.current?.abort()
      reset()
    },
    [reset],
  )

  const scan = () => {
    controller.current = new AbortController()
    const { signal } = controller.current
    run(async (progress) => {
      try {
        const review = await detectPages(file, items, sensitivity, progress, signal)
        if (signal.aborted) return null
        setSelected(new Set(review.selected))
        return review
      } catch (error) {
        if (!signal.aborted) throw error
        return null
      }
    })
  }
  const toggle = (pos) => {
    const next = new Set(selected)
    if (next.has(pos)) next.delete(pos)
    else next.add(pos)
    setSelected(next)
  }
  const group = (title, positions) => (
    <fieldset key={title} className="min-w-0">
      <legend className="mb-2 font-semibold">{title}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
        {positions.map((pos) => {
          const item = items[pos]
          return (
            <label
              key={item.id}
              className="cursor-pointer rounded-lg border border-slate-300 p-2 focus-within:ring-2 focus-within:ring-brand-500 dark:border-slate-600"
            >
              <Thumbnail t={thumbs[item.pageIndex]} item={item} pos={pos} />
              <span className="mt-2 flex items-center gap-2">
                <input type="checkbox" checked={selected.has(pos)} onChange={() => toggle(pos)} />
                Remove page {pos + 1}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
  const all = selected.size === items.length
  return (
    <section aria-label="Page cleanup" className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
      <div className="flex flex-wrap items-center gap-3">
        <label>
          Blank page sensitivity
          <select
            className="field-input ml-2 w-auto"
            value={sensitivity}
            disabled={running}
            onChange={(e) => {
              setSensitivity(e.target.value)
              reset()
            }}
          >
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
          </select>
        </label>
        <button type="button" className="btn-ghost" disabled={running} onClick={scan}>
          Auto-detect blank and duplicate pages
        </button>
      </div>
      {running && progress && <Progress {...progress} />}
      {error && (
        <Note type="error" title="Couldn’t check pages">
          {error}
        </Note>
      )}
      {result &&
        (result.blanks.length || result.duplicates.length ? (
          <>
            <p role="status">
              Review the previews. Only checked pages will be removed. Editing the page order or contents
              clears this review.
            </p>
            {result.blanks.length > 0 && group('Possible blank pages', result.blanks)}
            {result.duplicates.map((positions) =>
              group(`Duplicate group · page ${positions[0] + 1} and copies`, positions),
            )}
            {all && <p role="alert">Keep at least one page.</p>}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary"
                disabled={!selected.size || all}
                onClick={() => onConfirm(items.filter((_, pos) => !selected.has(pos)))}
              >
                Confirm removal ({selected.size})
              </button>
              <button type="button" className="btn-ghost" onClick={reset}>
                Cancel review
              </button>
            </div>
          </>
        ) : (
          <p role="status">No blank or duplicate pages found.</p>
        ))}
    </section>
  )
}
