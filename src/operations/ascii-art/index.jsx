import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
import { formatBytes, baseName } from '../../lib/format.js'
import { downloadText } from '../../lib/download.js'
import { convertImageToAscii } from './helpers.js'
import { IMAGE_FORMATS_HINT } from '../../lib/imageCanvas.js'

export default function AsciiArt() {
  const [file, setFile] = useState(null)
  const [width, setWidth] = useState(100)
  const [invert, setInvert] = useState(false)
  const [copyStatus, setCopyStatus] = useState('')
  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()

  const pick = (files) => {
    setFile(files[0])
    setCopyStatus('')
    reset()
    if (files[0]) {
      go(files[0], width, invert)
    }
  }

  const go = async (targetFile = file, w = width, inv = invert) => {
    if (!targetFile) return
    setCopyStatus('')
    const output = await run((p) => convertImageToAscii(targetFile, { width: w, invert: inv }, p))
    if (output) {
      await trackFiles([targetFile], 'ascii-art')
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.text)
      setCopyStatus('Copied!')
    } catch {
      setCopyStatus('Copy blocked. Select the preview and copy manually.')
    }
  }

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="image/*"
        multiple={false}
        label="Drop an image here or click to browse"
        hint={IMAGE_FORMATS_HINT}
        className={file ? '!flex-row !p-2' : ''}
      />

      {file && (
        <>
          <div className="card flex items-center gap-3 p-3">
            <Icon name="image" className="h-5 w-5 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
            <span className="text-xs text-slate-400">{formatBytes(file.size)}</span>
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <label className="space-y-1">
              <span className="field-label" htmlFor="ascii-width">Character Width</span>
              <input
                id="ascii-width"
                type="number"
                min="20"
                max="250"
                className="field-input w-28"
                value={width}
                disabled={running}
                onChange={(e) => setWidth(Number(e.target.value) || 100)}
              />
            </label>
            <label className="flex items-center gap-2 pb-2 cursor-pointer">
              <input
                type="checkbox"
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 dark:border-slate-700 dark:bg-slate-900"
                checked={invert}
                disabled={running}
                onChange={(e) => setInvert(e.target.checked)}
              />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Invert colors</span>
            </label>
            <button
              type="button"
              className="btn-primary"
              onClick={() => go()}
              disabled={running}
            >
              <Icon name="image" className="h-4 w-4" />
              Generate ASCII Art
            </button>
          </div>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Couldn’t generate ASCII art">
          {error}
        </Note>
      )}

      {result?.text && (
        <div className="card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="field-label" htmlFor="ascii-preview">
              ASCII Art Preview
            </label>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {result.text.split('\n').length} lines
            </span>
          </div>
          <textarea
            id="ascii-preview"
            readOnly
            value={result.text}
            className="field-input h-96 font-mono text-xs leading-none whitespace-pre overflow-x-auto"
            spellCheck={false}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={copy}>
              <Icon name="copy" className="h-4 w-4" /> Copy
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() =>
                downloadText(result.text, `${baseName(file.name)}-ascii.txt`, 'text/plain')
              }
            >
              <Icon name="download" className="h-4 w-4" /> Download .txt
            </button>
            <span role="status" className="text-sm">
              {copyStatus}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
