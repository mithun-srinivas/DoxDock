import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
import { formatBytes, baseName } from '../../lib/format.js'
import { downloadText } from '../../lib/download.js'
import { extractText } from './helpers.js'
import { usePdfPageCount } from '../../hooks/usePdfPageCount.js'
import { useOperationSettings } from '../../hooks/useOperationSettings.js'
import OperationSettingsReset from '../../components/OperationSettingsReset.jsx'

const SETTING_VALIDATORS = { format: (value) => ['text', 'markdown'].includes(value) }

export default function ExtractText({ defaultFormat = 'text' }) {
  const [file, setFile] = useState(null)
  const [settings, updateSettings, resetSettings] = useOperationSettings(`extract-text-${defaultFormat}`, { format: defaultFormat }, SETTING_VALIDATORS)
  const { format } = settings
  const setFormat = (format) => updateSettings({ format })
  const [copyStatus, setCopyStatus] = useState('')
  const markdown = format === 'markdown'
  const preview = markdown ? 'Markdown' : 'Plain text'
  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()
  const { pageCount } = usePdfPageCount(file)
  const wordCount = result?.text.match(/[\p{L}\p{N}]\S*/gu)?.length ?? 0
  const charCount = result?.text?.length ?? 0

  const pick = (files) => {
    setFile(files[0])
    setCopyStatus('')
    reset()
  }
  const go = async (nextFormat) => {
    setCopyStatus('')
    const output = await run((p) => extractText(file, { format: nextFormat }, p))

    if (output) {
      await trackFiles([file], 'extract-text')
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
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
        className={file ? '!flex-row !p-2' : ''}
      />

      {file && (
        <>
          <div className="card flex items-center gap-3 p-3">
            <Icon name="fileText" className="h-5 w-5 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
            <span className="text-xs text-slate-400">
              {formatBytes(file.size)}
              {pageCount != null && ` · ${pageCount} page${pageCount === 1 ? '' : 's'}`}
            </span>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="field-label">Output</span>
              <select
                className="field-input"
                value={format}
                disabled={running}
                onChange={(e) => {
                  setFormat(e.target.value)
                  if (result) go(e.target.value)
                }}
              >
                <option value="text">Plain text (.txt)</option>
                <option value="markdown">Markdown (.md)</option>
              </select>
            </label>
            <button type="button" className="btn-primary" onClick={() => go(format)} disabled={running}>
              <Icon name="fileText" className="h-4 w-4" />
              {markdown ? 'Convert to Markdown' : 'Extract text'}
            </button>
            <OperationSettingsReset onReset={resetSettings} />
          </div>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Couldn’t extract text">
          {error}
        </Note>
      )}

      {result?.emptyPages.length > 0 && (
        <Note
          type="warning"
          title={result.text ? 'Some pages have no selectable text' : 'No extractable text found'}
        >
          {result.text
            ? `Pages without text: ${result.emptyPages.join(', ')}. `
            : 'This PDF may be scanned or image-only. '}
          For scans, export pages with PDF → Images, then use Image OCR to read the text offline.
        </Note>
      )}
      {result?.text && (
        <div className="card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="field-label" htmlFor="extracted-preview">
              {preview} preview
            </label>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'} · {wordCount} words · {charCount}{' '}
              characters
            </span>
          </div>
          <textarea
            id="extracted-preview"
            readOnly
            value={result.text}
            className="field-input h-96 font-mono text-sm leading-relaxed"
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
                downloadText(
                  result.text,
                  `${baseName(file.name)}.${markdown ? 'md' : 'txt'}`,
                  markdown ? 'text/markdown' : 'text/plain',
                )
              }
            >
              <Icon name="download" className="h-4 w-4" />
              Download {markdown ? '.md' : '.txt'}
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
