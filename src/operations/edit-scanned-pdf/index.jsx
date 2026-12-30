import { useState, useRef, useEffect, useCallback } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import { useJob } from '../../hooks/useJob.js'
import { baseName } from '../../lib/format.js'
import { downloadBlob } from '../../lib/download.js'
import {
  FONT_CSS,
  createOcrWorker,
  exportScannedPdf,
  isRegionModified,
  openForRender,
  recognizePdfPage,
  renderPage,
} from './helpers.js'

const FONT_OPTIONS = ['Helvetica', 'Times', 'Courier']

export default function EditScannedPdf() {
  const [file, setFile] = useState(null)
  const [pdfjsDoc, setPdfjsDoc] = useState(null)
  const [numPages, setNumPages] = useState(0)
  const [pageIndex, setPageIndex] = useState(0)
  const [dims, setDims] = useState(null)
  const [displayW, setDisplayW] = useState(760)
  const [regions, setRegions] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [showBoxes, setShowBoxes] = useState(true)
  const [ocrState, setOcrState] = useState({}) // pageIndex -> { status: 'running'|'done'|'error', message?, error? }
  const [loadError, setLoadError] = useState(null)
  const [outName, setOutName] = useState('')

  const bytesRef = useRef(null)
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const workerRef = useRef(null)
  const ocrQueueRef = useRef(Promise.resolve())
  const sessionIdRef = useRef(0)

  const exportJob = useJob()

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate().catch(() => {})
      workerRef.current = null
    }
  }, [])

  useEffect(() => terminateWorker, [terminateWorker])

  // Measure container width so the page fits cleanly on mobile and desktop.
  useEffect(() => {
    const measure = () => {
      if (!wrapRef.current) return
      const w = wrapRef.current.clientWidth - 32
      if (w > 200) setDisplayW(Math.min(820, w))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [file])

  const loadFile = async (f) => {
    sessionIdRef.current++
    setLoadError(null)
    setFile(f)
    setOutName(`${baseName(f.name)}-edited`)
    setRegions([])
    setSelectedId(null)
    setPageIndex(0)
    setDims(null)
    setOcrState({})
    exportJob.reset()
    try {
      const bytes = new Uint8Array(await f.arrayBuffer())
      bytesRef.current = bytes
      const doc = await openForRender(bytes)
      setPdfjsDoc(doc)
      setNumPages(doc.numPages)
    } catch (err) {
      setLoadError(err?.message || 'Could not open that PDF.')
      setFile(null)
    }
  }

  // Render the visible PDF page whenever pageIndex or displayW changes.
  useEffect(() => {
    let alive = true
    if (!pdfjsDoc || !canvasRef.current) return
    renderPage(pdfjsDoc, pageIndex + 1, canvasRef.current, displayW).then(
      (d) => alive && setDims(d),
    )
    return () => {
      alive = false
    }
  }, [pdfjsDoc, pageIndex, displayW])

  // Run local OCR for the current page once if not already scanned.
  const runOcrForPage = useCallback(
    (doc, targetPage) => {
      const session = sessionIdRef.current
      setOcrState((prev) => ({
        ...prev,
        [targetPage]: { status: 'running', message: 'Starting local OCR…' },
      }))

      ocrQueueRef.current = ocrQueueRef.current.then(async () => {
        if (sessionIdRef.current !== session) return
        try {
          if (!workerRef.current) {
            setOcrState((prev) => ({
              ...prev,
              [targetPage]: { status: 'running', message: 'Loading offline OCR engine…' },
            }))
            workerRef.current = await createOcrWorker((_, msg) => {
              if (sessionIdRef.current !== session) return
              setOcrState((prev) => ({
                ...prev,
                [targetPage]: { status: 'running', message: msg },
              }))
            })
          }
          if (sessionIdRef.current !== session) return
          const found = await recognizePdfPage(doc, targetPage, workerRef.current, (_, msg) => {
            if (sessionIdRef.current !== session) return
            setOcrState((prev) => ({
              ...prev,
              [targetPage]: { status: 'running', message: msg },
            }))
          })
          if (sessionIdRef.current !== session) return
          setRegions((prev) => [
            ...prev.filter((r) => r.page !== targetPage),
            ...found,
          ])
          setOcrState((prev) => ({
            ...prev,
            [targetPage]: { status: 'done', count: found.length },
          }))
        } catch (err) {
          if (sessionIdRef.current !== session) return
          setOcrState((prev) => ({
            ...prev,
            [targetPage]: {
              status: 'error',
              error: err?.message || 'OCR failed on this page.',
            },
          }))
        }
      })
    },
    [],
  )

  useEffect(() => {
    if (!pdfjsDoc) return
    const st = ocrState[pageIndex]
    if (!st) {
      runOcrForPage(pdfjsDoc, pageIndex)
    }
  }, [pdfjsDoc, pageIndex, ocrState, runOcrForPage])

  const scale = dims ? dims.scale : 1
  const pageRegions = regions.filter((r) => r.page === pageIndex)
  const modifiedCount = regions.filter(isRegionModified).length
  const selectedRegion = regions.find((r) => r.id === selectedId) || null
  const currentOcr = ocrState[pageIndex]

  const patchRegion = (id, patch) => {
    setRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
    exportJob.reset()
  }

  const finalName = () => {
    let n = (outName || `${baseName(file.name)}-edited`).trim().replace(/[\\/:*?"<>|]/g, '_')
    if (!/\.pdf$/i.test(n)) n += '.pdf'
    return n
  }

  const doExport = () =>
    exportJob.run((p) =>
      exportScannedPdf(bytesRef.current, regions, p).then((blob) => ({
        blob,
        filename: finalName(),
      })),
    )

  return (
    <div className="space-y-4">
      {!file && (
        <>
          <Dropzone
            onFiles={(fs) => loadFile(fs[0])}
            accept="application/pdf,.pdf"
            multiple={false}
            label="Drop a scanned PDF here or click to browse"
            hint="Runs 100% offline in your browser using local OCR"
          />
          {loadError && (
            <Note type="error" title="Could not open PDF">
              {loadError}
            </Note>
          )}
        </>
      )}

      {file && (
        <>
          {/* Status & box visibility bar */}
          <div className="card flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="flex items-center gap-2 text-sm">
              {currentOcr?.status === 'running' ? (
                <>
                  <Icon name="spinner" className="h-4 w-4 animate-spin text-brand-600" />
                  <span className="text-slate-600 dark:text-slate-300">
                    {currentOcr.message || 'Scanning page…'}
                  </span>
                </>
              ) : currentOcr?.status === 'error' ? (
                <>
                  <Icon name="alert" className="h-4 w-4 text-red-500" />
                  <span className="text-red-600 dark:text-red-400">{currentOcr.error}</span>
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1 text-xs"
                    onClick={() => runOcrForPage(pdfjsDoc, pageIndex)}
                  >
                    Retry OCR
                  </button>
                </>
              ) : (
                <>
                  <Icon name="check" className="h-4 w-4 text-brand-600" />
                  <span className="text-slate-600 dark:text-slate-300">
                    {pageRegions.length} text region{pageRegions.length === 1 ? '' : 's'} detected
                    {' · '}
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {modifiedCount}
                    </strong>{' '}
                    edited
                  </span>
                </>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showBoxes}
                onChange={(e) => setShowBoxes(e.target.checked)}
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Highlight detected text boxes
            </label>
          </div>

          {/* Formatting toolbar for selected text region */}
          {selectedRegion && (
            <div className="card flex flex-wrap items-center gap-2 p-2.5 text-xs">
              <span className="font-medium text-slate-500 dark:text-slate-400">Selected region:</span>
              <select
                aria-label="Font family"
                value={selectedRegion.fontFamily}
                onChange={(e) => patchRegion(selectedRegion.id, { fontFamily: e.target.value })}
                className="field-input h-8 w-auto py-1"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-1">
                <span className="text-slate-500">Size</span>
                <input
                  type="number"
                  min="6"
                  max="72"
                  step="0.5"
                  value={selectedRegion.fontSize}
                  onChange={(e) =>
                    patchRegion(selectedRegion.id, {
                      fontSize: Math.max(6, Math.min(72, Number(e.target.value) || 12)),
                    })
                  }
                  className="field-input h-8 w-16 py-1"
                />
              </label>

              <button
                type="button"
                title="Bold"
                onClick={() => patchRegion(selectedRegion.id, { bold: !selectedRegion.bold })}
                className={
                  'flex h-8 w-8 items-center justify-center rounded-lg font-bold ' +
                  (selectedRegion.bold
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')
                }
              >
                B
              </button>
              <button
                type="button"
                title="Italic"
                onClick={() => patchRegion(selectedRegion.id, { italic: !selectedRegion.italic })}
                className={
                  'flex h-8 w-8 items-center justify-center rounded-lg italic ' +
                  (selectedRegion.italic
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')
                }
              >
                I
              </button>

              <label className="flex items-center gap-1 pl-1">
                <span className="text-slate-500">Text</span>
                <input
                  type="color"
                  aria-label="Text color"
                  value={selectedRegion.color}
                  onChange={(e) => patchRegion(selectedRegion.id, { color: e.target.value })}
                  className="h-7 w-7 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5 dark:border-slate-600"
                />
              </label>

              <label className="flex items-center gap-1 pl-1">
                <span className="text-slate-500">Cover</span>
                <input
                  type="color"
                  aria-label="Cover background color"
                  value={selectedRegion.bgColor}
                  onChange={(e) => patchRegion(selectedRegion.id, { bgColor: e.target.value })}
                  className="h-7 w-7 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5 dark:border-slate-600"
                />
              </label>

              {isRegionModified(selectedRegion) && (
                <button
                  type="button"
                  className="btn-ghost ml-auto h-8 px-2 text-xs"
                  onClick={() =>
                    patchRegion(selectedRegion.id, { text: selectedRegion.originalText })
                  }
                >
                  Reset text
                </button>
              )}
            </div>
          )}

          {/* Page navigation */}
          {numPages > 1 && (
            <div className="flex items-center justify-center gap-4 text-sm">
              <button
                type="button"
                className="btn-secondary px-3 py-1"
                disabled={pageIndex === 0}
                onClick={() => {
                  setPageIndex((i) => Math.max(0, i - 1))
                  setSelectedId(null)
                }}
              >
                <Icon name="arrowUp" className="h-4 w-4 -rotate-90" /> Prev
              </button>
              <span className="tabular-nums text-slate-500">
                Page {pageIndex + 1} / {numPages}
              </span>
              <button
                type="button"
                className="btn-secondary px-3 py-1"
                disabled={pageIndex >= numPages - 1}
                onClick={() => {
                  setPageIndex((i) => Math.min(numPages - 1, i + 1))
                  setSelectedId(null)
                }}
              >
                Next <Icon name="arrowDown" className="h-4 w-4 -rotate-90" />
              </button>
            </div>
          )}

          {/* Scanned page canvas + in-place OCR text overlays */}
          <div
            ref={wrapRef}
            className="flex justify-center overflow-auto rounded-xl bg-slate-200/60 p-4 dark:bg-slate-800/40"
          >
            <div
              className="relative shadow-lg"
              style={{
                width: displayW,
                height: dims ? dims.heightPt * scale : Math.round(displayW * 1.3),
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setSelectedId(null)
              }}
            >
              <canvas ref={canvasRef} className="absolute left-0 top-0 rounded-sm" />
              {dims &&
                pageRegions.map((r) => {
                  const modified = isRegionModified(r)
                  const selected = selectedId === r.id
                  const active = modified || selected
                  const minW = r.w * scale
                  const estW = Math.max(minW, (r.text.length + 1) * r.fontSize * scale * 0.58)
                  return (
                    <input
                      key={r.id}
                      type="text"
                      value={r.text}
                      aria-label={`Edit text: ${r.originalText}`}
                      onFocus={() => setSelectedId(r.id)}
                      onChange={(e) => patchRegion(r.id, { text: e.target.value })}
                      className="absolute rounded-[2px] px-0.5 transition-colors focus:outline-none"
                      style={{
                        left: r.x * scale,
                        top: r.y * scale,
                        width: active ? estW : minW,
                        height: Math.max(14, r.h * scale),
                        fontSize: r.fontSize * scale,
                        lineHeight: 1.15,
                        fontFamily: FONT_CSS[r.fontFamily] || FONT_CSS.Helvetica,
                        fontWeight: r.bold ? 700 : 400,
                        fontStyle: r.italic ? 'italic' : 'normal',
                        color: active ? r.color : 'transparent',
                        caretColor: r.color,
                        backgroundColor: active ? r.bgColor : 'transparent',
                        border: selected
                          ? '1.5px solid #5ea9ff'
                          : modified
                            ? '1px solid rgba(59, 130, 246, 0.7)'
                            : showBoxes
                              ? '1px dashed rgba(94, 169, 255, 0.5)'
                              : '1px dashed transparent',
                        zIndex: selected ? 20 : modified ? 10 : 1,
                      }}
                    />
                  )
                })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              onClick={doExport}
              disabled={exportJob.running || modifiedCount === 0}
            >
              <Icon name="download" className="h-4 w-4" /> Apply edits &amp; download
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                sessionIdRef.current++
                setFile(null)
                setPdfjsDoc(null)
                setDims(null)
                setRegions([])
                setSelectedId(null)
                setOcrState({})
                exportJob.reset()
              }}
            >
              Choose another file
            </button>
            {modifiedCount === 0 && currentOcr?.status === 'done' && (
              <span className="text-xs text-slate-400">
                Click any detected text box on the page to edit it.
              </span>
            )}
          </div>

          {exportJob.running && exportJob.progress && (
            <Progress value={exportJob.progress.value} message={exportJob.progress.message} />
          )}
          {exportJob.error && (
            <Note type="error" title="Export failed">
              {exportJob.error}
            </Note>
          )}

          {exportJob.result && !exportJob.running && (
            <div className="card space-y-3 p-4">
              <p className="text-sm font-medium text-brand-700 dark:text-brand-300">
                Your edited PDF is ready — name it and download.
              </p>
              <label className="block space-y-1">
                <span className="field-label">File name</span>
                <input
                  className="field-input"
                  value={outName}
                  onChange={(e) => setOutName(e.target.value)}
                  placeholder="edited.pdf"
                />
              </label>
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  downloadBlob(exportJob.result.blob, finalName(), 'application/pdf')
                }
              >
                <Icon name="download" className="h-4 w-4" /> Download {finalName()}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
