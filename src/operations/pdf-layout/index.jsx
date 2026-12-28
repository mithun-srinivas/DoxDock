import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { baseName } from '../../lib/format.js'
import { layoutPdf } from './helpers.js'

export default function PdfLayout() {
  const [file, setFile] = useState(null)
  const [perSheet, setPerSheet] = useState(2)
  const [orientation, setOrientation] = useState('portrait')
  const [paper, setPaper] = useState('a4')
  const [booklet, setBooklet] = useState(false)
  const { running, progress, error, result, run, reset } = useJob()

  const pick = (files) => {
    setFile(files[0])
    reset()
  }

  const go = () =>
    run((onProgress) =>
      layoutPdf(file, { perSheet, orientation, booklet, paper }, onProgress).then((blob) => ({
        blob,
        filename: `${baseName(file.name)}-layout.pdf`,
      })),
    )

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
      />

      {file && (
        <>
          <p className="truncate text-sm font-medium">{file.name}</p>

          <div className="card space-y-4 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="field-label">Pages per sheet</span>
                <select
                  className="field-input"
                  value={perSheet}
                  onChange={(event) => {
                    setPerSheet(Number(event.target.value))
                    reset()
                  }}
                  disabled={booklet}
                >
                  {[1, 2, 4, 6, 9].map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="field-label">Orientation</span>
                <select
                  className="field-input"
                  value={orientation}
                  onChange={(event) => {
                    setOrientation(event.target.value)
                    reset()
                  }}
                  disabled={booklet}
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="field-label">Paper</span>
                <select
                  className="field-input"
                  value={paper}
                  onChange={(event) => {
                    setPaper(event.target.value)
                    reset()
                  }}
                >
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                </select>
              </label>
            </div>

            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={booklet}
                onChange={(event) => {
                  setBooklet(event.target.checked)
                  reset()
                }}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-600 dark:bg-slate-800"
              />
              Arrange as a booklet (2-up, landscape)
            </label>

            <button type="button" className="btn-primary w-full" onClick={go} disabled={running}>
              Create PDF layout
            </button>
          </div>
        </>
      )}

      <Note type="info" title="Printing and output">
        Print booklets double-sided and flip on the short edge. Links and comments are not preserved.
      </Note>

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && <Note type="error" title="Could not create PDF layout">{error}</Note>}
      {result && !running && <DownloadButton result={result} />}
    </div>
  )
}
