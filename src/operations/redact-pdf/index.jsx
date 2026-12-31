import { useEffect, useRef, useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { loadPdf } from '../../lib/pdfjs.js'
import PageCanvas from './PageCanvas.jsx'
import { redactPdf } from './helpers.js'

// Resolution used when rendering preview thumbnails (lower than the export DPI).
const PREVIEW_DPI = 96
const PREVIEW_SCALE = PREVIEW_DPI / 72

/**
 * Render a pdf.js page to an object URL (JPEG) for preview.
 * Caller is responsible for revoking the returned URL.
 */
async function renderPageUrl(page) {
  const viewport = page.getViewport({ scale: PREVIEW_SCALE })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: ctx, viewport }).promise
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.88))
  return URL.createObjectURL(blob)
}

export default function RedactPdf() {
  const [file, setFile] = useState(null)
  // Array of { url: string, ptWidth: number, ptHeight: number } — one per page.
  const [pages, setPages] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  // Map<pageNumber(1-indexed), Array<box>> — only pages with at least one box.
  const [boxesByPage, setBoxesByPage] = useState(new Map())
  const [currentPage, setCurrentPage] = useState(1)
  const urlsRef = useRef([])
  // Monotonically increasing load counter; lets us discard results from a
  // superseded load when the user drops a second file before the first finishes.
  const loadId = useRef(0)
  const { running, progress, error, result, run, reset } = useJob()

  // Revoke preview URLs when the component unmounts or a new file is loaded.
  const revokeAll = () => {
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u))
    urlsRef.current = []
  }

  useEffect(() => () => revokeAll(), [])

  const pick = async (files) => {
    // Stamp this load so stale results from a previous in-flight load are ignored.
    const id = ++loadId.current
    revokeAll()
    setPages([])
    setBoxesByPage(new Map())
    setCurrentPage(1)
    setLoadError('')
    reset()
    const f = files[0]
    setFile(f)
    setLoading(true)
    try {
      const bytes = new Uint8Array(await f.arrayBuffer())
      const pdf = await loadPdf(bytes)
      const rendered = []
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i)
        const url = await renderPageUrl(page)
        // A newer file was dropped while this one was still rendering — discard.
        if (id !== loadId.current) {
          URL.revokeObjectURL(url)
          return
        }
        const pt = page.getViewport({ scale: 1 })
        rendered.push({ url, ptWidth: pt.width, ptHeight: pt.height })
        urlsRef.current.push(url)
        page.cleanup?.()
      }
      setPages(rendered)
    } catch (err) {
      if (id === loadId.current) {
        setLoadError('Could not open this PDF. It may be damaged or password-protected.')
        console.error(err)
      }
    } finally {
      if (id === loadId.current) setLoading(false)
    }
  }

  const setPageBoxes = (pageNum, boxes) => {
    // Ignore box edits while an export is running — mid-export changes would
    // not be included in the in-progress render anyway.
    if (running) return
    setBoxesByPage((prev) => {
      const next = new Map(prev)
      if (boxes.length === 0) {
        next.delete(pageNum)
      } else {
        next.set(pageNum, boxes)
      }
      return next
    })
    reset()
  }

  const totalBoxes = [...boxesByPage.values()].reduce((s, b) => s + b.length, 0)

  const go = () =>
    run((p) => redactPdf(file, boxesByPage, p))

  const pageInfo = pages[currentPage - 1]
  const currentBoxes = boxesByPage.get(currentPage) ?? []

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={running ? undefined : pick}
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
        icon="fileText"
        disabled={running}
      />

      {loadError && (
        <Note type="error">{loadError}</Note>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Icon name="loader" className="h-4 w-4 animate-spin" />
          Rendering pages…
        </div>
      )}

      {pages.length > 0 && (
        <>
          {/* Page navigation */}
          {pages.length > 1 && (
            <div className="card flex flex-wrap items-center gap-2 p-3">
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                Page
              </span>
              <div className="flex flex-wrap gap-1.5">
                {pages.map((_, i) => {
                  const n = i + 1
                  const hasBoxes = boxesByPage.has(n)
                  const active = currentPage === n
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCurrentPage(n)}
                      className={`relative rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-brand-600 text-white'
                          : 'border border-slate-300 dark:border-slate-600 hover:border-brand-600'
                      }`}
                    >
                      {n}
                      {hasBoxes && (
                        <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-red-500" />
                      )}
                    </button>
                  )
                })}
              </div>
              <span className="ml-auto text-xs text-slate-400">
                Red dot = has redactions
              </span>
            </div>
          )}

          {/* Drawing canvas for the current page */}
          <div className="card space-y-3 p-4">
            <div className="flex items-center justify-between">
              <span className="field-label">
                Page {currentPage} — drag to draw a redaction box
              </span>
              {currentBoxes.length > 0 && (
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  onClick={() => setPageBoxes(currentPage, [])}
                >
                  <Icon name="trash" className="h-3.5 w-3.5" />
                  Clear page
                </button>
              )}
            </div>

            {pageInfo && (
              <PageCanvas
                pageUrl={pageInfo.url}
                ptWidth={pageInfo.ptWidth}
                ptHeight={pageInfo.ptHeight}
                boxes={currentBoxes}
                onChange={(boxes) => setPageBoxes(currentPage, boxes)}
              />
            )}

            <p className="text-xs text-slate-400">
              {currentBoxes.length === 0
                ? 'No boxes on this page yet.'
                : `${currentBoxes.length} box${currentBoxes.length === 1 ? '' : 'es'} on this page — drag again to add another`}
            </p>
          </div>

          {/* Summary + action */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              onClick={go}
              disabled={running || totalBoxes === 0}
            >
              <Icon name="eraser" className="h-4 w-4" />
              Redact PDF
            </button>
            {result && !running && <DownloadButton result={result} />}
            {totalBoxes > 0 && (
              <span className="text-sm text-slate-500">
                {totalBoxes} box{totalBoxes === 1 ? '' : 'es'} across{' '}
                {boxesByPage.size} page{boxesByPage.size === 1 ? '' : 's'}
              </span>
            )}
          </div>

          {totalBoxes === 0 && (
            <Note type="info">
              Draw at least one box over text or an image, then click Redact PDF.
            </Note>
          )}
        </>
      )}

      {running && progress && (
        <Progress value={progress.value} message={progress.message} />
      )}

      {error && (
        <Note type="error" title="Redaction failed">
          {error}
        </Note>
      )}

      {result && !running && (
        <Note type="info" title="Done — please check the file before sharing">
          {result.redactedPages} page{result.redactedPages === 1 ? '' : 's'} redacted
          across {result.pageCount} total. The covered content is gone from the file —
          not an overlay. Verify with copy-paste or Extract Text before sharing.
        </Note>
      )}
    </div>
  )
}
