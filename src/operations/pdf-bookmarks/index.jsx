import { useState } from 'react'
import { PDFDocument } from 'pdf-lib'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { baseName } from '../../lib/format.js'
import { usePdfPageCount } from '../../hooks/usePdfPageCount.js'
import { readPdfBookmarks, writeBookmarks } from './helpers.js'

function createBookmark(pageIndex = 0) {
  return {
    id: crypto.randomUUID(),
    title: 'New bookmark',
    pageIndex,
    children: [],
  }
}

function updateTree(items, id, updater) {
  return items.map((item) => {
    if (item.id === id) return updater(item)

    return {
      ...item,
      children: updateTree(item.children || [], id, updater),
    }
  })
}

function deleteFromTree(items, id) {
  return items
    .filter((item) => item.id !== id)
    .map((item) => ({
      ...item,
      children: deleteFromTree(item.children || [], id),
    }))
}

function moveInTree(items, id, direction) {
  const index = items.findIndex((item) => item.id === id)

  if (index !== -1) {
    const target = index + direction
    if (target < 0 || target >= items.length) return items

    const next = [...items]
    ;[next[index], next[target]] = [next[target], next[index]]
    return next
  }

  return items.map((item) => ({
    ...item,
    children: moveInTree(item.children || [], id, direction),
  }))
}

function BookmarkItem({
  bookmark,
  pageCount,
  depth,
  onChange,
  onDelete,
  onMove,
  onAddChild,
}) {
  return (
    <div className="space-y-2">
      <div
        className="card flex flex-wrap items-center gap-2 p-3"
        style={{ marginLeft: `${depth * 20}px` }}
      >
        <Icon name="bookmark" className="h-4 w-4 shrink-0 text-brand-600" />

        <input
          className="field-input min-w-0 flex-1"
          value={bookmark.title}
          aria-label="Bookmark title"
          onChange={(e) => onChange({ ...bookmark, title: e.target.value })}
        />

        <label className="flex items-center gap-2 text-xs text-slate-500">
          Page
          <select
            className="field-input w-20"
            value={bookmark.pageIndex}
            onChange={(e) =>
              onChange({ ...bookmark, pageIndex: Number(e.target.value) })
            }
          >
            {Array.from({ length: pageCount }, (_, index) => (
              <option key={index} value={index}>
                {index + 1}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn-ghost px-2 py-1 text-sm font-medium"
            onClick={() => onMove(bookmark.id, -1)}
            aria-label="Move bookmark up"
            title="Move up"
          >
            ↑ Up
          </button>

          <button
            type="button"
            className="btn-ghost px-2 py-1 text-sm font-medium"
            onClick={() => onMove(bookmark.id, 1)}
            aria-label="Move bookmark down"
            title="Move down"
          >
            ↓ Down
          </button>

          <button
            type="button"
            className="btn-ghost px-2 py-1"
            onClick={() => onAddChild(bookmark.id)}
            aria-label="Add child bookmark"
            title="Add nested bookmark"
          >
            <Icon name="plus" className="h-4 w-4" />
          </button>

          <button
            type="button"
            className="btn-ghost px-2 py-1 text-red-500"
            onClick={() => onDelete(bookmark.id)}
            aria-label="Delete bookmark"
            title="Delete bookmark"
          >
            <Icon name="trash-2" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {(bookmark.children || []).map((child) => (
        <BookmarkItem
          key={child.id}
          bookmark={child}
          pageCount={pageCount}
          depth={depth + 1}
          onChange={(updated) =>
            onChange({
              ...bookmark,
              children: updateTree(bookmark.children || [], updated.id, () => updated),
            })
          }
          onDelete={(id) =>
            onChange({
              ...bookmark,
              children: deleteFromTree(bookmark.children || [], id),
            })
          }
          onMove={(id, direction) =>
            onChange({
              ...bookmark,
              children: moveInTree(bookmark.children || [], id, direction),
            })
          }
          onAddChild={(id) =>
            onChange({
              ...bookmark,
              children: updateTree(bookmark.children || [], id, (item) => ({
                ...item,
                children: [...(item.children || []), createBookmark(item.pageIndex)],
              })),
            })
          }
        />
      ))}
    </div>
  )
}

export default function PdfBookmarks() {
  const [file, setFile] = useState(null)
  const [bookmarks, setBookmarks] = useState([])
  const [unsupportedCount, setUnsupportedCount] = useState(0)
  const [loadError, setLoadError] = useState('')
  const loadJob = useJob()
  const buildJob = useJob()
  const { pageCount } = usePdfPageCount(file)

  const pick = async (files) => {
    const selected = files[0]

    setFile(selected)
    setBookmarks([])
    setUnsupportedCount(0)
    setLoadError('')
    buildJob.reset()

    try {
      const result = await loadJob.run(() => readPdfBookmarks(selected))
      if (result) {
        setBookmarks(result.bookmarks)
        setUnsupportedCount(result.unsupportedCount)
      }
    } catch (error) {
      setLoadError(error.message || 'Could not read this PDF.')
    }
  }

  const addBookmark = () => {
    setBookmarks((previous) => [
      ...previous,
      createBookmark(),
    ])
  }

  const changeBookmark = (updated) => {
    setBookmarks((previous) =>
      updateTree(previous, updated.id, () => updated),
    )
  }

  const deleteBookmark = (id) => {
    setBookmarks((previous) => deleteFromTree(previous, id))
  }

  const moveBookmark = (id, direction) => {
    setBookmarks((previous) => moveInTree(previous, id, direction))
  }

  const addChild = (id) => {
    setBookmarks((previous) =>
      updateTree(previous, id, (bookmark) => ({
        ...bookmark,
        children: [
          ...(bookmark.children || []),
          createBookmark(bookmark.pageIndex),
        ],
      })),
    )
  }

  const exportPdf = () =>
    buildJob.run(async () => {
      const pdf = await PDFDocument.load(await file.arrayBuffer(), {
        updateMetadata: false,
      })

      writeBookmarks(pdf, bookmarks)

      const bytes = await pdf.save()

      return {
        blob: new Blob([bytes], { type: 'application/pdf' }),
        filename: `${baseName(file.name)}-bookmarks.pdf`,
      }
    })

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
      />

      {file && (
        <div className="card flex items-center gap-3 p-3">
          <Icon name="fileText" className="h-5 w-5 text-brand-600" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {file.name}
          </span>
          <span className="text-xs text-slate-400">
            {pageCount != null ? `${pageCount} pages` : 'Reading PDF...'}
          </span>
        </div>
      )}

      {loadJob.running && loadJob.progress && (
        <Progress
          value={loadJob.progress.value}
          message={loadJob.progress.message}
        />
      )}

      {loadError && (
        <Note type="error" title="Could not read PDF">
          {loadError}
        </Note>
      )}

      {loadJob.error && (
        <Note type="error" title="Could not load bookmarks">
          {loadJob.error}
        </Note>
      )}

      {file && pageCount > 0 && !loadJob.running && !loadError && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-800 dark:text-slate-100">
                Bookmarks
              </h3>
              <p className="text-sm text-slate-500">
                {bookmarks.length} top-level bookmarks
              </p>
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={addBookmark}
            >
              <Icon name="plus" className="h-4 w-4" />
              Add bookmark
            </button>
          </div>

          {unsupportedCount > 0 && (
            <Note type="warning" title="Some bookmarks are unsupported">
              {unsupportedCount} bookmark
              {unsupportedCount === 1 ? '' : 's'} use external links or
              unsupported destinations. Export is disabled to prevent
              accidentally removing them from your PDF.
            </Note>
          )}

          {bookmarks.length === 0 ? (
            <div className="card p-6 text-center">
              <Icon
                name="bookmark"
                className="mx-auto mb-2 h-8 w-8 text-slate-400"
              />
              <p className="text-sm text-slate-500">
                No page bookmarks found. Add your first bookmark.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {bookmarks.map((bookmark) => (
                <BookmarkItem
                  key={bookmark.id}
                  bookmark={bookmark}
                  pageCount={pageCount}
                  depth={0}
                  onChange={changeBookmark}
                  onDelete={deleteBookmark}
                  onMove={moveBookmark}
                  onAddChild={addChild}
                />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              onClick={exportPdf}
              disabled={buildJob.running || unsupportedCount > 0}
            >
              <Icon name="download" className="h-4 w-4" />
              Export PDF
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
            <Note type="error" title="Could not export PDF">
              {buildJob.error}
            </Note>
          )}
        </>
      )}
    </div>
  )
}
