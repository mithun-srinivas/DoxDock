import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { usePdfPageCount } from '../../hooks/usePdfPageCount.js'
import { baseName } from '../../lib/format.js'
import { insertBlankPages } from './helpers.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
export default function InsertBlankPages() {
  const [file, setFile] = useState(null)
  const [opts, setOpts] = useState({ position: 'end', pages: '', every: 1, size: 'match' })
  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()
  const { pageCount } = usePdfPageCount(file)

  const set = (key) => (e) => {
    setOpts({ ...opts, [key]: e.target.value })
    reset()
  }

  const go = async () => {
    const output = await run((onProgress) =>
      insertBlankPages(file, opts, onProgress).then((blob) => ({
        blob,
        filename: `${baseName(file.name)}-with-blanks.pdf`,
      })),
    )

    if (output) {
      await trackFiles([file], 'insert-blank-pages')
    }
  }
  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={(files) => { setFile(files[0]); reset() }}
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
      />

      {file && (
        <>
          <p className="truncate text-sm font-medium">
            {file.name}
            {pageCount != null && ` · ${pageCount} page${pageCount === 1 ? '' : 's'}`}
          </p>
          <div className="card grid gap-4 p-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="field-label">Insert blank pages</span>
              <select className="field-input" value={opts.position} onChange={set('position')}>
                <option value="start">At the start</option>
                <option value="end">At the end</option>
                <option value="after">After chosen pages</option>
                <option value="every">After every N pages</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="field-label">Page size</span>
              <select className="field-input" value={opts.size} onChange={set('size')}>
                <option value="match">Match neighbouring page</option>
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
              </select>
            </label>
            {opts.position === 'after' && (
              <label className="space-y-1">
                <span className="field-label">Page numbers</span>
                <input className="field-input" placeholder="e.g. 1,3" value={opts.pages} onChange={set('pages')} />
              </label>
            )}
            {opts.position === 'every' && (
              <label className="space-y-1">
                <span className="field-label">N (pages per group)</span>
                <input className="field-input" type="number" min="1" value={opts.every} onChange={set('every')} />
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary" onClick={go} disabled={running}>
              Insert pages
            </button>
            {result && <DownloadButton result={result} />}
          </div>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && <Note type="error" title="Could not insert pages">{error}</Note>}
    </div>
  )
}
