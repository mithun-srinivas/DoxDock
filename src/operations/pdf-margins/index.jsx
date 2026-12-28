import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { addPdfMargins } from './helpers.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
export default function PdfMargins() {
  const [file, setFile] = useState(null)
  const [mode, setMode] = useState('uniform')
  const [unit, setUnit] = useState('mm')
  const [uniform, setUniform] = useState('15')
  const [top, setTop] = useState('15')
  const [right, setRight] = useState('15')
  const [bottom, setBottom] = useState('15')
  const [left, setLeft] = useState('15')
  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()

  const handleFiles = (files) => {
    setFile(files[0] || null)
    reset()
  }

  const handleRun = async (e) => {
    e.preventDefault()
    if (!file) return

    const outName = file.name.replace(/\.pdf$/i, '') + '-margins.pdf'

    const output = await run((onProgress) =>
      addPdfMargins(
        file,
        { mode, unit, uniform, top, right, bottom, left },
        onProgress,
      ).then((blob) => ({ blob, filename: outName })),
    )

    if (output) {
      await trackFiles([file], 'pdf-margins')
    }
  }

  return (
    <form onSubmit={handleRun} className="space-y-6">
      <Dropzone
        onFiles={handleFiles}
        accept="application/pdf,.pdf"
        multiple={false}
        label={file ? file.name : undefined}
      />

      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <fieldset className="flex items-center gap-2">
            <legend className="field-label mb-1">Margin mode</legend>
            <button
              type="button"
              onClick={() => {
                setMode('uniform')
                reset()
              }}
              aria-pressed={mode === 'uniform'}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition focus:outline-none focus:ring-2 focus:ring-brand-500 ${mode === 'uniform'
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-brand-500'
                }`}
            >
              Uniform
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('per-side')
                reset()
              }}
              aria-pressed={mode === 'per-side'}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition focus:outline-none focus:ring-2 focus:ring-brand-500 ${mode === 'per-side'
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-brand-500'
                }`}
            >
              Per side
            </button>
          </fieldset>

          <div>
            <label htmlFor="pdf-margins-unit" className="field-label">
              Unit
            </label>
            <select
              id="pdf-margins-unit"
              value={unit}
              onChange={(e) => {
                setUnit(e.target.value)
                reset()
              }}
              className="field-input"
            >
              <option value="mm">Millimeters (mm)</option>
              <option value="in">Inches (in)</option>
            </select>
          </div>
        </div>

        {mode === 'uniform' ? (
          <div className="max-w-xs">
            <label htmlFor="pdf-margins-uniform" className="field-label">
              Margin on all sides ({unit})
            </label>
            <input
              id="pdf-margins-uniform"
              type="number"
              min="0"
              step="any"
              value={uniform}
              onChange={(e) => {
                setUniform(e.target.value)
                reset()
              }}
              className="field-input w-full"
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="pdf-margins-top" className="field-label">
                Top ({unit})
              </label>
              <input
                id="pdf-margins-top"
                type="number"
                min="0"
                step="any"
                value={top}
                onChange={(e) => {
                  setTop(e.target.value)
                  reset()
                }}
                className="field-input w-full"
              />
            </div>
            <div>
              <label htmlFor="pdf-margins-right" className="field-label">
                Right ({unit})
              </label>
              <input
                id="pdf-margins-right"
                type="number"
                min="0"
                step="any"
                value={right}
                onChange={(e) => {
                  setRight(e.target.value)
                  reset()
                }}
                className="field-input w-full"
              />
            </div>
            <div>
              <label htmlFor="pdf-margins-bottom" className="field-label">
                Bottom ({unit})
              </label>
              <input
                id="pdf-margins-bottom"
                type="number"
                min="0"
                step="any"
                value={bottom}
                onChange={(e) => {
                  setBottom(e.target.value)
                  reset()
                }}
                className="field-input w-full"
              />
            </div>
            <div>
              <label htmlFor="pdf-margins-left" className="field-label">
                Left ({unit})
              </label>
              <input
                id="pdf-margins-left"
                type="number"
                min="0"
                step="any"
                value={left}
                onChange={(e) => {
                  setLeft(e.target.value)
                  reset()
                }}
                className="field-input w-full"
              />
            </div>
          </div>
        )}
      </div>

      {file && (
        <button type="submit" className="btn-primary" disabled={running}>
          Add margins
        </button>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Could not add margins">
          {error}
        </Note>
      )}
      {result && <DownloadButton result={result} />}
    </form>
  )
}
