import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { formatBytes, baseName } from '../../lib/format.js'
import { pdfToHtml } from './helpers.js'

export default function PdfToHtml() {
  const [file, setFile] = useState(null)
  const [layout, setLayout] = useState('semantic')
  const job = useJob()

  function pick(files) {
    const selected = files?.[0]
    if (!selected) return

    setFile(selected)
    job.reset()
  }

  async function go() {
    if (!file) return

    await job.run(async (onProgress) => {
      const blob = await pdfToHtml(file, { layout }, onProgress)

      return {
        blob,
        filename: `${baseName(file.name)}.html`,
      }
    })
  }

  return (
    <div className="space-y-6">
      <Dropzone
        accept="application/pdf,.pdf"
        onFiles={pick}
        multiple={false}
        label="Drop a PDF here or click to browse"
        icon="fileText"
      />

      {file && (
        <div className="card flex items-center gap-3 p-3">
          <Icon name="fileText" className="h-5 w-5 text-brand-600" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {file.name}
          </span>
          <span className="text-xs text-slate-400">
            {formatBytes(file.size)}
          </span>
          <button
            type="button"
            onClick={() => {
              setFile(null)
              job.reset()
            }}
            aria-label="Remove PDF"
            className="btn-secondary"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="space-y-2">
        <label htmlFor="html-layout" className="text-sm font-medium">
          HTML layout
        </label>

        <select
          id="html-layout"
          value={layout}
          onChange={(event) => {
            setLayout(event.target.value)
            job.reset()
          }}
          className="input w-full"
        >
          <option value="semantic">Semantic / reflowed</option>
          <option value="positioned">Positioned / original layout</option>
        </select>

        <p className="text-sm text-slate-500">
          Semantic HTML prioritizes readable, responsive text.
          Positioned HTML attempts to preserve the original page layout.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          onClick={go}
          disabled={!file || job.running}
        >
          <Icon name="fileCode" className="h-4 w-4" />
          Convert to HTML
        </button>

        {job.result && (
          <DownloadButton result={job.result} />
        )}
      </div>

      {job.running && job.progress && (
        <Progress
          value={job.progress.value}
          message={job.progress.message}
        />
      )}

      {job.error && (
        <Note type="error" title="Conversion failed">
          {job.error}
        </Note>
      )}

      {job.result && (
        <Note type="success">
          PDF converted successfully.
        </Note>
      )}

      <Note>
        Conversion runs locally in your browser. The exported HTML embeds
        rendered page images and does not require an internet connection.
      </Note>
    </div>
  )
}
