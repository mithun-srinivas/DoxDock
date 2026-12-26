import { useEffect, useRef, useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { formatBytes } from '../../lib/format.js'
import { excelToPdf, listSheets } from './helpers.js'

const ACCEPT =
  '.xlsx,.xlsm,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.oasis.opendocument.spreadsheet'

export default function ExcelToPdf() {
  const [file, setFile] = useState(null)
  const [sheets, setSheets] = useState(null)
  const [selected, setSelected] = useState(() => new Set())
  const [openError, setOpenError] = useState(null)
  const [orientation, setOrientation] = useState('landscape')
  const [pageSize, setPageSize] = useState('A4')
  const [scale, setScale] = useState('fit')
  const [headerRows, setHeaderRows] = useState('auto')
  const { running, slow, progress, error, result, run, reset } = useJob()
  const work = useRef(null)

  // Only one worker at a time; starting something new stops the previous one.
  const nextSignal = () => {
    work.current?.abort()
    work.current = new AbortController()
    return work.current.signal
  }
  useEffect(() => () => work.current?.abort(), [])

  const pick = async (files) => {
    const next = files[0]
    const signal = nextSignal()
    setFile(next)
    setSheets(null)
    setOpenError(null)
    reset()
    try {
      const list = await listSheets(next, signal)
      if (signal.aborted) return
      setSheets(list)
      setSelected(new Set(list.filter((s) => !s.hidden).map((s) => s.name)))
    } catch (err) {
      if (!signal.aborted) setOpenError(err.message)
    }
  }

  const change = (setter) => (e) => {
    setter(e.target.value)
    if (!running) reset() // the old PDF no longer matches the options
  }
  const select = (names) => {
    setSelected(new Set(names))
    if (!running) reset()
  }
  const toggle = (name) => {
    const names = new Set(selected)
    if (!names.delete(name)) names.add(name)
    select(names)
  }

  const go = () => {
    const options = {
      sheets: sheets.filter((s) => selected.has(s.name)).map((s) => s.name),
      orientation,
      pageSize,
      scale,
      headerRows,
    }
    const signal = nextSignal()
    run((onProgress) => excelToPdf(file, options, onProgress, signal))
  }
  const cancel = () => {
    reset() // first, so that the stopped job is not reported as an error
    work.current?.abort()
  }

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept={ACCEPT}
        multiple={false}
        label="Drop a spreadsheet here or click to browse"
        hint="Excel (.xlsx, .xlsm) or OpenDocument (.ods)"
      />

      {file && (
        <div className="card flex items-center gap-3 p-3">
          <Icon name="table" className="h-5 w-5 text-brand-600" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">{formatBytes(file.size)}</span>
        </div>
      )}

      {file && !sheets && !openError && <Progress message="Opening workbook…" />}
      {openError && (
        <Note type="error" title="Could not open this file">
          {openError}
        </Note>
      )}

      {sheets && (
        <>
          <fieldset className="card space-y-4 p-4" disabled={running} aria-label="Conversion options">
            <div role="group" aria-label="Sheets to include" className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="field-label !mb-0">
                  Sheets to include ({selected.size} of {sheets.length})
                </span>
                {sheets.length > 1 && (
                  <span className="flex gap-2">
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => select(sheets.map((s) => s.name))}
                    >
                      Select all
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => select([])}>
                      Clear
                    </button>
                  </span>
                )}
              </div>
              <ul className="max-h-60 space-y-1 overflow-y-auto">
                {sheets.map((sheet) => (
                  <li key={sheet.name}>
                    <label className="flex items-center gap-2 py-1 text-sm text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={selected.has(sheet.name)}
                        onChange={() => toggle(sheet.name)}
                        className="accent-brand-600"
                      />
                      <span className="min-w-0 break-words">{sheet.name}</span>
                      {sheet.hidden && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">(hidden sheet)</span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="field-label">Orientation</span>
                <select className="field-input" value={orientation} onChange={change(setOrientation)}>
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="field-label">Page size</span>
                <select className="field-input" value={pageSize} onChange={change(setPageSize)}>
                  <option value="A4">A4</option>
                  <option value="Letter">Letter</option>
                  <option value="Legal">Legal</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="field-label">Scale</span>
                <select className="field-input" value={scale} onChange={change(setScale)}>
                  <option value="fit">Fit to page width</option>
                  <option value="100">100%</option>
                  <option value="75">75%</option>
                  <option value="50">50%</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="field-label">Repeat on each page</span>
                <select className="field-input" value={headerRows} onChange={change(setHeaderRows)}>
                  <option value="auto">Frozen rows, or the first row</option>
                  <option value="0">No header rows</option>
                  <option value="1">Top row</option>
                  <option value="2">Top 2 rows</option>
                  <option value="3">Top 3 rows</option>
                  <option value="4">Top 4 rows</option>
                  <option value="5">Top 5 rows</option>
                </select>
              </label>
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary" onClick={go} disabled={running || !selected.size}>
              <Icon name="table" className="h-4 w-4" />
              {running ? 'Converting…' : 'Convert to PDF'}
            </button>
            {running && slow && (
              <button
                type="button"
                onClick={cancel}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-red-500 bg-red-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:border-red-600 hover:bg-red-600"
              >
                <Icon name="x" className="h-4 w-4" />
                Cancel
              </button>
            )}
            {result && <DownloadButton result={result} />}
          </div>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Conversion failed">
          {error}
        </Note>
      )}
      {result && (
        <p className="text-sm text-slate-600 dark:text-slate-300" role="status">
          {result.pages === 1 ? '1 page' : `${result.pages} pages`} ready.
        </p>
      )}
      {result?.notices.length > 0 && (
        <Note type="warning" title="Please check">
          <ul className="list-disc space-y-1 pl-4">
            {result.notices.map((notice) => (
              <li key={notice} className="break-words">
                {notice}
              </li>
            ))}
          </ul>
        </Note>
      )}
    </div>
  )
}
