
import { useState, useEffect, useRef } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
import { baseName } from '../../lib/format.js'
import Thumbnail from './Thumbnail.jsx'
import DetectionReview from './DetectionReview.jsx'
import { renderThumbnails } from './render.js'
import { buildFromOrder } from './helpers.js'

export default function OrganizePdf() {
  const [file, setFile] = useState(null)
  const [thumbs, setThumbs] = useState([])
  const [items, setItems] = useState([])
  const [dragIndex, setDragIndex] = useState(null)
  const [revision, setRevision] = useState(0)

  const upload = useRef(0)
  const nextItemId = useRef(0)

  const thumbJob = useJob()
  const buildJob = useJob()
  const { trackFiles } = useRecentFiles()

  useEffect(
    () => () => {
      upload.current++
    },
    [],
  )

  useEffect(
    () => () => thumbs.forEach((t) => URL.revokeObjectURL(t.url)),
    [thumbs],
  )

  const pick = async (files) => {
    const version = ++upload.current
    setDragIndex(null)

    const f = files[0]
    setFile(f)
    setThumbs([])
    setItems([])
    buildJob.reset()

    const result = await thumbJob.run((p) => renderThumbnails(f, p))

    if (version !== upload.current) {
      result?.forEach((t) => URL.revokeObjectURL(t.url))
      return
    }

    if (result) {
      setThumbs(result)
      setItems(
        result.map((t) => ({
          id: nextItemId.current++,
          pageIndex: t.index,
          rotation: 0,
        })),
      )
    }
  }

  const thumbFor = (idx) => thumbs.find((t) => t.index === idx)

  const updateItems = (update) => {
    buildJob.reset()
    setRevision((v) => v + 1)
    setItems(update)
  }

  const move = (from, to) =>
    updateItems((prev) => {
      if (from < 0 || from >= prev.length || to < 0 || to >= prev.length) {
        return prev
      }

      const next = [...prev]
      const [it] = next.splice(from, 1)
      next.splice(to, 0, it)
      return next
    })

  const remove = (pos) =>
    updateItems((prev) => prev.filter((_, i) => i !== pos))

  const rotate = (id) =>
    updateItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, rotation: (item.rotation + 90) % 360 }
          : item,
      ),
    )

  const duplicate = (id) => {
    const copyId = nextItemId.current++

    updateItems((prev) => {
      const pos = prev.findIndex((item) => item.id === id)

      if (pos < 0) return prev

      const next = [...prev]
      next.splice(pos + 1, 0, { ...prev[pos], id: copyId })
      return next
    })
  }

  const resetItems = () =>
    updateItems(
      thumbs.map((t) => ({
        id: nextItemId.current++,
        pageIndex: t.index,
        rotation: 0,
      })),
    )

  const build = async () => {
    const output = await buildJob.run((p) =>
      buildFromOrder(file, items, p).then((blob) => ({
        blob,
        filename: `${baseName(file.name)}-organized.pdf`,
      })),
    )

    if (output) {
      await trackFiles([file], 'organize-pdf')
    }
  }

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
        icon="fileText"
      />

      {thumbJob.running && thumbJob.progress && (
        <Progress
          value={thumbJob.progress.value}
          message={thumbJob.progress.message}
        />
      )}

      {thumbJob.error && (
        <Note type="error" title="Couldn’t open this PDF">
          {thumbJob.error}
        </Note>
      )}

      {thumbs.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {items.length} page{items.length === 1 ? '' : 's'} in output from{' '}
              {thumbs.length} source page{thumbs.length === 1 ? '' : 's'} —
              drag to reorder, rotate or duplicate pages, or delete them.
            </p>

            <button
              type="button"
              className="btn-ghost px-2 py-1 text-xs"
              onClick={resetItems}
            >
              {items.length ? 'Reset' : 'Restore pages'}
            </button>
          </div>

          {items.length === 0 && (
            <p role="status" className="text-sm text-slate-600 dark:text-slate-300">
              All pages were removed. Restore pages to continue.
            </p>
          )}

          {items.length > 0 && (
            <>
              <DetectionReview
                key={revision}
                file={file}
                items={items}
                thumbs={thumbs}
                onConfirm={updateItems}
              />

              <ul
                aria-label="Pages in output PDF"
                className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5"
              >
                {items.map((item, pos) => {
                  const t = thumbFor(item.pageIndex)

                  return (
                    <li
                      key={item.id}
                      draggable
                      onDragStart={() => setDragIndex(pos)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()

                        if (dragIndex != null && dragIndex !== pos) {
                          move(dragIndex, pos)
                        }

                        setDragIndex(null)
                      }}
                      className="group relative cursor-grab overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      {t && <Thumbnail t={t} item={item} pos={pos} />}

                      <span
                        title={`Original page ${item.pageIndex + 1}`}
                        className="absolute left-1 top-1 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-medium text-white"
                      >
                        {pos + 1}
                      </span>

                      <button
                        type="button"
                        onClick={() => remove(pos)}
                        aria-label={`Delete page at position ${pos + 1}, original page ${item.pageIndex + 1}`}
                        className="absolute right-1 top-1 rounded-full bg-red-600 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                      >
                        <Icon name="x" className="h-3 w-3" />
                      </button>

                      <div className="flex items-center justify-center gap-1 border-t border-slate-100 p-1 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => rotate(item.id)}
                          aria-label={`Rotate page at position ${pos + 1}, original page ${item.pageIndex + 1} 90 degrees clockwise`}
                          title="Rotate 90° clockwise"
                          className="btn-ghost p-1"
                        >
                          <Icon name="rotate" className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => duplicate(item.id)}
                          aria-label={`Duplicate page at position ${pos + 1}, original page ${item.pageIndex + 1}`}
                          title="Duplicate page"
                          className="btn-ghost p-1"
                        >
                          <Icon name="copy" className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={build}
                  disabled={buildJob.running}
                >
                  <Icon name="check" className="h-4 w-4" />
                  Apply changes
                </button>

                {buildJob.result && (
                  <DownloadButton result={buildJob.result} />
                )}
              </div>

              {buildJob.running && buildJob.progress && (
                <Progress
                  value={buildJob.progress.value}
                  message={buildJob.progress.message}
                />
              )}

              {buildJob.error && (
                <Note type="error" title="Couldn’t build the PDF">
                  {buildJob.error}
                </Note>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
