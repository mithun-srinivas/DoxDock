import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
import { formatBytes, baseName } from '../../lib/format.js'
import { downloadBlob } from '../../lib/download.js'
import {
  FIELD_TYPES,
  FIELD_TYPE_LIST,
  FIELD_STYLE,
  MIN_FIELD_SIZE,
  openPdfForDesign,
  renderPdfPage,
  clampFieldToPage,
  screenRectToPdfRect,
  createField,
  duplicateField,
  normalizeOptions,
  sanitizeFieldName,
  serializeLayout,
  parseLayout,
  applyFormFields,
  roundPt,
} from './helpers.js'

const RESIZE_HANDLES = [
  { id: 'nw', className: '-left-1.5 -top-1.5 cursor-nwse-resize' },
  { id: 'n', className: 'left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize' },
  { id: 'ne', className: '-right-1.5 -top-1.5 cursor-nesw-resize' },
  { id: 'e', className: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
  { id: 'se', className: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
  { id: 's', className: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
  { id: 'sw', className: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
  { id: 'w', className: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
]

const ZOOM_OPTIONS = [
  { value: 0.75, label: '75%' },
  { value: 1, label: '100%' },
  { value: 1.25, label: '125%' },
  { value: 1.5, label: '150%' },
]

function isEditableTarget(el) {
  if (!el) return false
  const tag = el.tagName?.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable
}

export default function MakePdfFillable() {
  const [file, setFile] = useState(null)
  const [pdfBytes, setPdfBytes] = useState(null)
  const [pdfDoc, setPdfDoc] = useState(null)
  const [pageCount, setPageCount] = useState(0)
  const [pageIndex, setPageIndex] = useState(0)
  const [pageDims, setPageDims] = useState(null)
  const [containerWidth, setContainerWidth] = useState(640)
  const [zoom, setZoom] = useState(1)

  const [tool, setTool] = useState('text') // 'select' | 'text' | 'checkbox' | 'radio' | 'dropdown' | 'signature'
  const [fields, setFields] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [draftRect, setDraftRect] = useState(null) // top-left PDF pt while dragging to draw
  const [statusNote, setStatusNote] = useState(null) // { type, message }
  const [loadError, setLoadError] = useState(null)

  const canvasRef = useRef(null)
  const overlayRef = useRef(null)
  const stageRef = useRef(null)
  const layoutInputRef = useRef(null)
  const dragRef = useRef(null)

  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()

  // Measure the available stage width so pages fit responsively on mobile & desktop.
  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const updateWidth = () => {
      const next = Math.max(280, Math.floor(el.clientWidth - 32))
      setContainerWidth(next)
    }
    updateWidth()
    const obs = new ResizeObserver(updateWidth)
    obs.observe(el)
    return () => obs.disconnect()
  }, [pdfDoc])

  const pickFile = useCallback(
    async (files) => {
      const f = files[0]
      if (!f) return
      setFile(f)
      setPdfDoc(null)
      setPdfBytes(null)
      setPageDims(null)
      setPageIndex(0)
      setFields([])
      setSelectedId(null)
      setDraftRect(null)
      setStatusNote(null)
      setLoadError(null)
      reset()
      try {
        const buf = await f.arrayBuffer()
        const doc = await openPdfForDesign(buf)
        setPdfBytes(buf)
        setPdfDoc(doc)
        setPageCount(doc.numPages)
      } catch {
        setLoadError('Could not read this PDF. Encrypted or corrupted PDFs are not supported.')
      }
    },
    [reset],
  )

  const clearFile = () => {
    setFile(null)
    setPdfDoc(null)
    setPdfBytes(null)
    setPageDims(null)
    setPageCount(0)
    setPageIndex(0)
    setFields([])
    setSelectedId(null)
    setDraftRect(null)
    setStatusNote(null)
    setLoadError(null)
    reset()
  }

  // Render the active page whenever pdfDoc, pageIndex, containerWidth, or zoom changes.
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return
    let cancelled = false
    const baseFit = Math.min(containerWidth, 720)
    const targetCssWidth = Math.max(240, Math.round(baseFit * zoom))
    renderPdfPage(pdfDoc, pageIndex + 1, canvasRef.current, targetCssWidth).then((dims) => {
      if (!cancelled) setPageDims(dims)
    })
    return () => {
      cancelled = true
    }
  }, [pdfDoc, pageIndex, containerWidth, zoom])

  const pageFields = useMemo(() => fields.filter((f) => f.pageIndex === pageIndex), [fields, pageIndex])

  const selectedField = useMemo(() => fields.find((f) => f.id === selectedId) || null, [fields, selectedId])

  const radioGroupCount = useMemo(() => {
    if (!selectedField || selectedField.type !== 'radio') return 0
    return fields.filter((f) => f.type === 'radio' && f.name === selectedField.name).length
  }, [fields, selectedField])

  const markDirty = useCallback(() => {
    if (result) reset()
  }, [result, reset])

  const updateField = useCallback(
    (id, patch) => {
      setFields((prev) => {
        const target = prev.find((f) => f.id === id)
        if (!target) return prev

        return prev.map((f) => {
          // Enforce mutually exclusive default selection within a radio group.
          if (
            target.type === 'radio' &&
            patch.defaultChecked === true &&
            f.type === 'radio' &&
            f.id !== id &&
            f.name === (patch.name ?? target.name)
          ) {
            return { ...f, defaultChecked: false }
          }
          if (f.id !== id) return f
          const merged = { ...f, ...patch }
          if (
            pageDims &&
            f.pageIndex === pageIndex &&
            ('x' in patch || 'y' in patch || 'width' in patch || 'height' in patch)
          ) {
            const bounded = clampFieldToPage(merged, pageDims.widthPt, pageDims.heightPt)
            return { ...merged, ...bounded }
          }
          return merged
        })
      })
      markDirty()
    },
    [pageDims, pageIndex, markDirty],
  )

  const deleteField = useCallback(
    (id) => {
      setFields((prev) => prev.filter((f) => f.id !== id))
      setSelectedId((prev) => (prev === id ? null : prev))
      markDirty()
    },
    [markDirty],
  )

  const duplicateSelected = useCallback(() => {
    if (!selectedField) return
    const copy = duplicateField(
      selectedField,
      fields,
      selectedField.pageIndex === pageIndex ? pageDims : null,
    )
    setFields((prev) => [...prev, copy])
    setSelectedId(copy.id)
    markDirty()
  }, [selectedField, fields, pageIndex, pageDims, markDirty])

  // Keyboard nudging & deletion when a field is selected.
  useEffect(() => {
    if (!selectedId || !pageDims) return
    const onKeyDown = (e) => {
      if (isEditableTarget(e.target)) return
      if (e.key === 'Escape') {
        setSelectedId(null)
        setTool('select')
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteField(selectedId)
        return
      }
      const step = e.shiftKey ? 10 : 1
      let dx = 0
      let dy = 0
      if (e.key === 'ArrowLeft') dx = -step
      else if (e.key === 'ArrowRight') dx = step
      else if (e.key === 'ArrowUp') dy = -step
      else if (e.key === 'ArrowDown') dy = step
      if (dx || dy) {
        e.preventDefault()
        setFields((prev) =>
          prev.map((f) => {
            if (f.id !== selectedId || f.pageIndex !== pageIndex) return f
            const bounded = clampFieldToPage(
              { x: f.x + dx, y: f.y + dy, width: f.width, height: f.height },
              pageDims.widthPt,
              pageDims.heightPt,
            )
            return { ...f, ...bounded }
          }),
        )
        markDirty()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedId, pageDims, pageIndex, deleteField, markDirty])

  // Convert a pointer event into top-left PDF points relative to the page overlay.
  const pointerToPdf = (e) => {
    if (!overlayRef.current || !pageDims) return { x: 0, y: 0 }
    const rect = overlayRef.current.getBoundingClientRect()
    const px = Math.max(0, Math.min(e.clientX - rect.left, rect.width))
    const py = Math.max(0, Math.min(e.clientY - rect.top, rect.height))
    const pdf = screenRectToPdfRect(
      { x: px, y: py, width: 0, height: 0 },
      pageDims.widthPt,
      pageDims.heightPt,
      rect.width,
      rect.height,
    )
    return { x: pdf.x, y: pdf.y }
  }

  const onOverlayPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (!pageDims || !overlayRef.current) return

    if (tool === 'select') {
      setSelectedId(null)
      return
    }

    e.preventDefault()
    const pt = pointerToPdf(e)
    overlayRef.current.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      mode: 'draw',
      pointerId: e.pointerId,
      startX: pt.x,
      startY: pt.y,
      currX: pt.x,
      currY: pt.y,
    }
    setDraftRect({ x: pt.x, y: pt.y, width: 0, height: 0 })
  }

  const onFieldPointerDown = (e, field) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.stopPropagation()
    e.preventDefault()
    if (!pageDims || !overlayRef.current) return
    setSelectedId(field.id)
    const pt = pointerToPdf(e)
    overlayRef.current.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      mode: 'move',
      pointerId: e.pointerId,
      fieldId: field.id,
      startX: pt.x,
      startY: pt.y,
      origin: { x: field.x, y: field.y, width: field.width, height: field.height },
    }
  }

  const onHandlePointerDown = (e, field, handle) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.stopPropagation()
    e.preventDefault()
    if (!pageDims || !overlayRef.current) return
    setSelectedId(field.id)
    const pt = pointerToPdf(e)
    overlayRef.current.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      mode: 'resize',
      handle,
      pointerId: e.pointerId,
      fieldId: field.id,
      startX: pt.x,
      startY: pt.y,
      origin: { x: field.x, y: field.y, width: field.width, height: field.height },
    }
  }

  const onOverlayPointerMove = (e) => {
    const drag = dragRef.current
    if (!drag || !pageDims) return
    const pt = pointerToPdf(e)
    const dx = pt.x - drag.startX
    const dy = pt.y - drag.startY

    if (drag.mode === 'draw') {
      drag.currX = pt.x
      drag.currY = pt.y
      const x = Math.min(drag.startX, pt.x)
      const y = Math.min(drag.startY, pt.y)
      const width = Math.abs(pt.x - drag.startX)
      const height = Math.abs(pt.y - drag.startY)
      setDraftRect({ x, y, width, height })
      return
    }

    if (drag.mode === 'move') {
      const bounded = clampFieldToPage(
        {
          x: drag.origin.x + dx,
          y: drag.origin.y + dy,
          width: drag.origin.width,
          height: drag.origin.height,
        },
        pageDims.widthPt,
        pageDims.heightPt,
      )
      setFields((prev) => prev.map((f) => (f.id === drag.fieldId ? { ...f, ...bounded } : f)))
      markDirty()
      return
    }

    if (drag.mode === 'resize') {
      const { origin, handle } = drag
      let left = origin.x
      let top = origin.y
      let right = origin.x + origin.width
      let bottom = origin.y + origin.height

      if (handle.includes('w')) left = Math.min(Math.max(0, origin.x + dx), right - MIN_FIELD_SIZE)
      if (handle.includes('e'))
        right = Math.max(Math.min(pageDims.widthPt, origin.x + origin.width + dx), left + MIN_FIELD_SIZE)
      if (handle.includes('n')) top = Math.min(Math.max(0, origin.y + dy), bottom - MIN_FIELD_SIZE)
      if (handle.includes('s'))
        bottom = Math.max(Math.min(pageDims.heightPt, origin.y + origin.height + dy), top + MIN_FIELD_SIZE)

      const next = {
        x: roundPt(left),
        y: roundPt(top),
        width: roundPt(right - left),
        height: roundPt(bottom - top),
      }
      setFields((prev) => prev.map((f) => (f.id === drag.fieldId ? { ...f, ...next } : f)))
      markDirty()
    }
  }

  const onOverlayPointerUp = (e) => {
    const drag = dragRef.current
    if (!drag) return
    overlayRef.current?.releasePointerCapture?.(e.pointerId)
    dragRef.current = null

    if (drag.mode === 'draw' && pageDims) {
      const x = Math.min(drag.startX, drag.currX)
      const y = Math.min(drag.startY, drag.currY)
      const w = Math.abs(drag.currX - drag.startX)
      const h = Math.abs(drag.currY - drag.startY)
      const def = FIELD_TYPES[tool] || FIELD_TYPES.text
      const isClick = w < 6 && h < 6

      const rect = isClick
        ? {
            x: drag.startX,
            y: drag.startY,
            width: def.defaultWidth,
            height: def.defaultHeight,
          }
        : {
            x,
            y,
            width: Math.max(w, MIN_FIELD_SIZE),
            height: Math.max(h, MIN_FIELD_SIZE),
          }

      const nextField = createField(tool, pageIndex, rect, fields, pageDims)
      setFields((prev) => [...prev, nextField])
      setSelectedId(nextField.id)
      setDraftRect(null)
      markDirty()
    }
  }

  const saveLayout = () => {
    if (!fields.length) return
    const json = serializeLayout(fields)
    const blob = new Blob([json], { type: 'application/json' })
    const name = file ? `${baseName(file.name)}-form-layout.json` : 'form-layout.json'
    downloadBlob(blob, name)
    setStatusNote({
      type: 'info',
      message: `Saved ${fields.length} field${fields.length === 1 ? '' : 's'} to ${name}.`,
    })
  }

  const loadLayoutFile = async (e) => {
    const layoutFile = e.target.files?.[0]
    e.target.value = ''
    if (!layoutFile) return
    try {
      const text = await layoutFile.text()
      const { fields: loaded, skippedOutOfRange } = parseLayout(text, pageCount || Infinity)
      setFields(loaded)
      setSelectedId(loaded[0]?.id || null)
      if (loaded[0] && loaded[0].pageIndex !== pageIndex) {
        setPageIndex(loaded[0].pageIndex)
      }
      markDirty()
      setStatusNote({
        type: skippedOutOfRange ? 'warning' : 'info',
        message: skippedOutOfRange
          ? `Loaded ${loaded.length} field${loaded.length === 1 ? '' : 's'} (${skippedOutOfRange} skipped because their page does not exist in this PDF).`
          : `Loaded ${loaded.length} field${loaded.length === 1 ? '' : 's'} from ${layoutFile.name}.`,
      })
    } catch (err) {
      setStatusNote({ type: 'error', message: err?.message || 'Could not load layout template.' })
    }
  }

  const exportPdf = async () => {
    if (!pdfBytes || !fields.length || !file) return
    const output = await run((onProgress) =>
      applyFormFields(pdfBytes.slice(0), fields, onProgress).then((blob) => ({
        blob,
        filename: `${baseName(file.name)}-fillable.pdf`,
      })),
    )
    if (output) {
      await trackFiles([file], 'make-pdf-fillable')
    }
  }

  // Convert PDF-point rectangle into CSS percentage so overlays stay locked at any zoom/DPI.
  const toPercentStyle = (rect) => {
    if (!pageDims) return {}
    return {
      left: `${(rect.x / pageDims.widthPt) * 100}%`,
      top: `${(rect.y / pageDims.heightPt) * 100}%`,
      width: `${(rect.width / pageDims.widthPt) * 100}%`,
      height: `${(rect.height / pageDims.heightPt) * 100}%`,
    }
  }

  const fieldsByPage = useMemo(() => {
    return [...fields].sort((a, b) => a.pageIndex - b.pageIndex || a.y - b.y || a.x - b.x)
  }, [fields])

  return (
    <div className="space-y-5">
      {!pdfDoc && (
        <Dropzone
          onFiles={pickFile}
          accept="application/pdf,.pdf"
          multiple={false}
          label="Drop a PDF here to add fillable form fields"
          icon="form"
        />
      )}

      {loadError && (
        <Note type="error" title="Could not open PDF">
          {loadError}
        </Note>
      )}

      {file && pdfDoc && (
        <>
          {/* File summary bar */}
          <div className="card flex flex-wrap items-center gap-3 p-3">
            <Icon name="form" className="h-5 w-5 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {formatBytes(file.size)} · {pageCount} page{pageCount === 1 ? '' : 's'} · {fields.length} field
              {fields.length === 1 ? '' : 's'}
            </span>
            <button type="button" className="btn-ghost px-2.5 py-1.5 text-xs" onClick={clearFile}>
              <Icon name="x" className="h-3.5 w-3.5" />
              Change PDF
            </button>
          </div>

          {/* Designer toolbar */}
          <div className="card flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Form field tools">
              <button
                type="button"
                aria-pressed={tool === 'select'}
                onClick={() => setTool('select')}
                className={
                  tool === 'select' ? 'btn-primary px-3 py-1.5 text-xs' : 'btn-secondary px-3 py-1.5 text-xs'
                }
              >
                <Icon name="cursor" className="h-3.5 w-3.5" />
                Select
              </button>
              {FIELD_TYPE_LIST.map((def) => {
                const active = tool === def.id
                return (
                  <button
                    key={def.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTool(def.id)}
                    className={
                      active ? 'btn-primary px-3 py-1.5 text-xs' : 'btn-secondary px-3 py-1.5 text-xs'
                    }
                    title={def.label}
                  >
                    <Icon name={def.icon} className="h-3.5 w-3.5" />
                    {def.shortLabel}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={saveLayout}
                disabled={!fields.length}
                title="Save field layout as a reusable local JSON file"
              >
                <Icon name="download" className="h-3.5 w-3.5" />
                Save layout
              </button>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={() => layoutInputRef.current?.click()}
                title="Load a previously saved JSON layout template"
              >
                <Icon name="upload" className="h-3.5 w-3.5" />
                Load layout
              </button>
              <input
                ref={layoutInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={loadLayoutFile}
              />
              {fields.length > 0 && (
                <button
                  type="button"
                  className="btn-ghost px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  onClick={() => {
                    setFields([])
                    setSelectedId(null)
                    markDirty()
                  }}
                >
                  <Icon name="trash" className="h-3.5 w-3.5" />
                  Clear all
                </button>
              )}
            </div>
          </div>

          {statusNote && (
            <Note
              type={statusNote.type}
              title={
                statusNote.type === 'error'
                  ? 'Template error'
                  : statusNote.type === 'warning'
                    ? 'Template loaded with warnings'
                    : 'Template updated'
              }
            >
              <div className="flex items-start justify-between gap-3">
                <span>{statusNote.message}</span>
                <button
                  type="button"
                  className="shrink-0 text-xs underline opacity-80 hover:opacity-100"
                  onClick={() => setStatusNote(null)}
                >
                  Dismiss
                </button>
              </div>
            </Note>
          )}

          {/* Main designer workspace */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_310px]">
            {/* Left: Interactive PDF page canvas */}
            <div className="min-w-0 space-y-3">
              {/* Page nav & zoom controls */}
              <div className="card flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn-secondary px-2 py-1 text-xs"
                    disabled={pageIndex <= 0}
                    onClick={() => {
                      setPageIndex((p) => Math.max(0, p - 1))
                      setSelectedId(null)
                    }}
                    aria-label="Previous page"
                  >
                    <Icon name="chevronDown" className="h-3.5 w-3.5 rotate-90" />
                  </button>
                  <span className="min-w-[82px] text-center text-xs font-medium text-slate-700 dark:text-slate-200">
                    Page {pageIndex + 1} / {pageCount}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary px-2 py-1 text-xs"
                    disabled={pageIndex >= pageCount - 1}
                    onClick={() => {
                      setPageIndex((p) => Math.min(pageCount - 1, p + 1))
                      setSelectedId(null)
                    }}
                    aria-label="Next page"
                  >
                    <Icon name="chevronDown" className="h-3.5 w-3.5 -rotate-90" />
                  </button>
                  {pageCount > 2 && (
                    <input
                      type="range"
                      min="0"
                      max={pageCount - 1}
                      value={pageIndex}
                      onChange={(e) => {
                        setPageIndex(Number(e.target.value))
                        setSelectedId(null)
                      }}
                      className="hidden w-28 accent-brand-600 sm:block"
                      aria-label="Jump to page"
                    />
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{pageFields.length} on page</span>
                  <label className="flex items-center gap-1.5">
                    <span className="sr-only">Zoom level</span>
                    <select
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                    >
                      {ZOOM_OPTIONS.map((z) => (
                        <option key={z.value} value={z.value}>
                          {z.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div ref={stageRef} className="card overflow-auto bg-slate-100/80 p-4 dark:bg-slate-950/50">
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                  {tool === 'select'
                    ? 'Click a field to select, drag to move, or drag a handle to resize. Arrow keys nudge (Shift for 10pt); Delete removes.'
                    : `Click to drop a ${FIELD_TYPES[tool].label.toLowerCase()}, or drag to draw its exact size. Drag existing fields to reposition them.`}
                </p>

                <div className="flex justify-center">
                  <div className="relative inline-block touch-none select-none border border-slate-300 bg-white shadow-md dark:border-slate-700">
                    <canvas ref={canvasRef} className="block" />
                    <div
                      ref={overlayRef}
                      className={`absolute inset-0 ${
                        tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
                      }`}
                      onPointerDown={onOverlayPointerDown}
                      onPointerMove={onOverlayPointerMove}
                      onPointerUp={onOverlayPointerUp}
                      onPointerCancel={onOverlayPointerUp}
                    >
                      {pageFields.map((f) => {
                        const style = FIELD_STYLE[f.type] || FIELD_STYLE.text
                        const isSelected = f.id === selectedId
                        return (
                          <div
                            key={f.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`${FIELD_TYPES[f.type].label}: ${f.name}${
                              f.type === 'radio' ? ` (${f.optionValue})` : ''
                            }`}
                            onFocus={() => setSelectedId(f.id)}
                            onPointerDown={(e) => onFieldPointerDown(e, f)}
                            style={toPercentStyle(f)}
                            className={`absolute box-border flex items-center border-2 transition-shadow ${
                              style.border
                            } ${style.bg} ${
                              isSelected ? `z-20 ring-2 ${style.ring}` : 'z-10 hover:brightness-95'
                            } cursor-move`}
                          >
                            {/* Small floating name pill on selected field */}
                            {isSelected && (
                              <span
                                className={`pointer-events-none absolute -top-5 left-0 max-w-[180px] truncate rounded px-1.5 py-0.5 text-[10px] font-medium leading-none shadow-sm ${style.badge}`}
                              >
                                {f.name}
                                {f.type === 'radio' ? `:${f.optionValue}` : ''}
                              </span>
                            )}

                            {/* Visual preview by type */}
                            {f.type === 'checkbox' && (
                              <span className="pointer-events-none flex h-full w-full items-center justify-center text-[11px] font-bold text-emerald-700">
                                {f.defaultChecked ? '✓' : ''}
                              </span>
                            )}
                            {f.type === 'radio' && (
                              <span className="pointer-events-none flex h-full w-full items-center justify-center">
                                <span
                                  className={`h-[55%] w-[55%] rounded-full border border-violet-700 ${
                                    f.defaultChecked ? 'bg-violet-700' : 'bg-white/70'
                                  }`}
                                />
                              </span>
                            )}
                            {f.type === 'text' && (
                              <span className="pointer-events-none truncate px-1.5 text-[10px] font-medium text-sky-900/80">
                                {f.defaultValue || f.name}
                              </span>
                            )}
                            {f.type === 'dropdown' && (
                              <span className="pointer-events-none flex w-full items-center justify-between gap-1 px-1.5 text-[10px] font-medium text-amber-900/85">
                                <span className="truncate">{f.defaultValue || f.options?.[0] || f.name}</span>
                                <span aria-hidden="true">▾</span>
                              </span>
                            )}
                            {f.type === 'signature' && (
                              <span className="pointer-events-none flex h-full w-full flex-col justify-end px-2 pb-1 text-[10px] italic text-rose-800/85">
                                <span className="border-b border-dashed border-rose-500/80 pb-0.5">
                                  Sign: {f.name}
                                </span>
                              </span>
                            )}

                            {/* Resize handles when selected */}
                            {isSelected &&
                              RESIZE_HANDLES.map((h) => (
                                <span
                                  key={h.id}
                                  data-handle={h.id}
                                  onPointerDown={(e) => onHandlePointerDown(e, f, h.id)}
                                  className={`absolute h-3 w-3 rounded-sm border border-white bg-brand-600 shadow-sm ${h.className}`}
                                />
                              ))}
                          </div>
                        )
                      })}

                      {/* Live draw preview */}
                      {draftRect && draftRect.width > 2 && draftRect.height > 2 && (
                        <div
                          style={toPercentStyle(draftRect)}
                          className={`pointer-events-none absolute border-2 border-dashed ${
                            (FIELD_STYLE[tool] || FIELD_STYLE.text).border
                          } ${(FIELD_STYLE[tool] || FIELD_STYLE.text).bg}`}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Properties Inspector + Fields List */}
            <div className="space-y-4">
              <div className="card space-y-4 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Field properties
                  </h3>
                  {selectedField && (
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        (FIELD_STYLE[selectedField.type] || FIELD_STYLE.text).badge
                      }`}
                    >
                      {FIELD_TYPES[selectedField.type].shortLabel} · p.{selectedField.pageIndex + 1}
                    </span>
                  )}
                </div>

                {!selectedField ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Select a field on the page or in the list below to edit its name, options, size, or flags.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className="field-label text-xs">
                        {selectedField.type === 'radio' ? 'Radio group name' : 'Field name'}
                      </span>
                      <input
                        className="field-input py-1.5 text-xs"
                        value={selectedField.name}
                        onChange={(e) => updateField(selectedField.id, { name: e.target.value })}
                        onBlur={(e) =>
                          updateField(selectedField.id, {
                            name: sanitizeFieldName(e.target.value, FIELD_TYPES[selectedField.type].prefix),
                          })
                        }
                      />
                    </label>

                    {selectedField.type === 'radio' && (
                      <>
                        <label className="block space-y-1">
                          <span className="field-label text-xs">Option value</span>
                          <input
                            className="field-input py-1.5 text-xs"
                            value={selectedField.optionValue}
                            onChange={(e) => updateField(selectedField.id, { optionValue: e.target.value })}
                            onBlur={(e) =>
                              updateField(selectedField.id, {
                                optionValue: sanitizeFieldName(e.target.value, 'option'),
                              })
                            }
                          />
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {radioGroupCount} button{radioGroupCount === 1 ? '' : 's'} share group{' '}
                          <code className="rounded bg-slate-100 px-1 py-0.5 dark:bg-slate-800">
                            {selectedField.name}
                          </code>
                          . Radio buttons with the same group name are mutually exclusive.
                        </p>
                      </>
                    )}

                    {/* Position & size in PDF points */}
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        ['x', 'X (pt)'],
                        ['y', 'Y (pt)'],
                        ['width', 'Width (pt)'],
                        ['height', 'Height (pt)'],
                      ].map(([key, label]) => (
                        <label key={key} className="block space-y-1">
                          <span className="field-label text-[11px]">{label}</span>
                          <input
                            type="number"
                            step="1"
                            min={key === 'width' || key === 'height' ? MIN_FIELD_SIZE : 0}
                            className="field-input py-1 text-xs"
                            value={roundPt(selectedField[key])}
                            onChange={(e) => updateField(selectedField.id, { [key]: Number(e.target.value) })}
                          />
                        </label>
                      ))}
                    </div>

                    {/* Type-specific properties */}
                    {selectedField.type === 'text' && (
                      <>
                        <label className="block space-y-1">
                          <span className="field-label text-xs">Default value</span>
                          {selectedField.multiline ? (
                            <textarea
                              rows={2}
                              className="field-input py-1.5 text-xs"
                              value={selectedField.defaultValue}
                              onChange={(e) =>
                                updateField(selectedField.id, { defaultValue: e.target.value })
                              }
                            />
                          ) : (
                            <input
                              className="field-input py-1.5 text-xs"
                              value={selectedField.defaultValue}
                              onChange={(e) =>
                                updateField(selectedField.id, { defaultValue: e.target.value })
                              }
                            />
                          )}
                        </label>
                        <label className="block space-y-1">
                          <span className="field-label text-xs">Font size (pt)</span>
                          <input
                            type="number"
                            min="6"
                            max="72"
                            className="field-input py-1 text-xs"
                            value={selectedField.fontSize}
                            onChange={(e) =>
                              updateField(selectedField.id, {
                                fontSize: Math.max(6, Math.min(72, Number(e.target.value) || 12)),
                              })
                            }
                          />
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            className="accent-brand-600"
                            checked={selectedField.multiline}
                            onChange={(e) => updateField(selectedField.id, { multiline: e.target.checked })}
                          />
                          Multiline text
                        </label>
                      </>
                    )}

                    {(selectedField.type === 'checkbox' || selectedField.type === 'radio') && (
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          className="accent-brand-600"
                          checked={selectedField.defaultChecked}
                          onChange={(e) =>
                            updateField(selectedField.id, { defaultChecked: e.target.checked })
                          }
                        />
                        {selectedField.type === 'checkbox' ? 'Checked by default' : 'Selected by default'}
                      </label>
                    )}

                    {selectedField.type === 'dropdown' && (
                      <>
                        <label className="block space-y-1">
                          <span className="field-label text-xs">Options (one per line)</span>
                          <textarea
                            rows={4}
                            className="field-input py-1.5 text-xs"
                            value={(selectedField.options || []).join('\n')}
                            onChange={(e) => {
                              const rawLines = e.target.value.split(/\r?\n/)
                              const cleaned = normalizeOptions(rawLines)
                              updateField(selectedField.id, {
                                options: rawLines,
                                defaultValue: cleaned.includes(selectedField.defaultValue)
                                  ? selectedField.defaultValue
                                  : '',
                              })
                            }}
                            onBlur={(e) => {
                              const cleaned = normalizeOptions(e.target.value)
                              updateField(selectedField.id, {
                                options: cleaned.length ? cleaned : ['Option 1'],
                              })
                            }}
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="field-label text-xs">Default selection</span>
                          <select
                            className="field-input py-1.5 text-xs"
                            value={selectedField.defaultValue}
                            onChange={(e) => updateField(selectedField.id, { defaultValue: e.target.value })}
                          >
                            <option value="">— none —</option>
                            {normalizeOptions(selectedField.options).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="field-label text-xs">Font size (pt)</span>
                          <input
                            type="number"
                            min="6"
                            max="72"
                            className="field-input py-1 text-xs"
                            value={selectedField.fontSize}
                            onChange={(e) =>
                              updateField(selectedField.id, {
                                fontSize: Math.max(6, Math.min(72, Number(e.target.value) || 12)),
                              })
                            }
                          />
                        </label>
                      </>
                    )}

                    <label className="block space-y-1">
                      <span className="field-label text-xs">Tooltip (optional)</span>
                      <input
                        className="field-input py-1.5 text-xs"
                        placeholder="Helpful hint for readers"
                        value={selectedField.tooltip}
                        onChange={(e) => updateField(selectedField.id, { tooltip: e.target.value })}
                      />
                    </label>

                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          className="accent-brand-600"
                          checked={selectedField.required}
                          onChange={(e) => updateField(selectedField.id, { required: e.target.checked })}
                        />
                        Required
                      </label>
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          className="accent-brand-600"
                          checked={selectedField.readOnly}
                          onChange={(e) => updateField(selectedField.id, { readOnly: e.target.checked })}
                        />
                        Read-only
                      </label>
                    </div>

                    <div className="flex items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <button
                        type="button"
                        className="btn-secondary flex-1 px-2.5 py-1.5 text-xs"
                        onClick={duplicateSelected}
                      >
                        <Icon name="copy" className="h-3.5 w-3.5" />
                        Duplicate
                      </button>
                      <button
                        type="button"
                        className="btn-secondary px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        onClick={() => deleteField(selectedField.id)}
                      >
                        <Icon name="trash" className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* All fields overview list */}
              <div className="card space-y-2.5 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    All fields ({fields.length})
                  </h3>
                  {pageFields.length > 0 && (
                    <button
                      type="button"
                      className="text-[11px] text-rose-600 hover:underline dark:text-rose-400"
                      onClick={() => {
                        setFields((prev) => prev.filter((f) => f.pageIndex !== pageIndex))
                        if (selectedField?.pageIndex === pageIndex) setSelectedId(null)
                        markDirty()
                      }}
                    >
                      Clear page
                    </button>
                  )}
                </div>

                {fieldsByPage.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No fields added yet. Pick a field type above and click or drag on the PDF page.
                  </p>
                ) : (
                  <ul className="max-h-60 space-y-1 overflow-y-auto pr-1">
                    {fieldsByPage.map((f) => {
                      const active = f.id === selectedId
                      return (
                        <li
                          key={f.id}
                          className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                            active
                              ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/40'
                              : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            onClick={() => {
                              setPageIndex(f.pageIndex)
                              setSelectedId(f.id)
                            }}
                          >
                            <Icon
                              name={FIELD_TYPES[f.type].icon}
                              className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                            />
                            <span className="min-w-0 flex-1 truncate font-medium">
                              {f.name}
                              {f.type === 'radio' ? ` (${f.optionValue})` : ''}
                            </span>
                            <span className="shrink-0 text-[10px] text-slate-400">p.{f.pageIndex + 1}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${f.name}`}
                            className="shrink-0 rounded p-0.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                            onClick={() => deleteField(f.id)}
                          >
                            <Icon name="x" className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Export action bar */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              onClick={exportPdf}
              disabled={running || !fields.length}
            >
              <Icon name="download" className="h-4 w-4" />
              Export fillable PDF
            </button>
            {result && <DownloadButton result={result} />}
            {!fields.length && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Add at least one field to enable export.
              </span>
            )}
          </div>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Export failed">
          {error}
        </Note>
      )}
    </div>
  )
}
