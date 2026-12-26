import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import { useJob } from '../../hooks/useJob.js'
import { formatBytes } from '../../lib/format.js'
import { extractPdfText } from '../../lib/extractText.js'
import { countStats } from './helpers.js'

function StatCard({ label, value }) {
  return (
    <div className="card p-3">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</div>
    </div>
  )
}

export default function WordCounter() {
  const [mode, setMode] = useState('text')
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const { running, progress, error, result, run, reset } = useJob()

  const textStats = countStats(text)
  const stats = mode === 'text' ? textStats : result

  const handleFile = (files) => {
    const picked = files[0]
    if (!picked) return
    setFile(picked)
    reset()
    run(async (p) => {
      const pages = await extractPdfText(picked, p)
      return countStats(pages.join('\n'), pages.length)
    })
  }

  const switchMode = (nextMode) => {
    setMode(nextMode)
    if (nextMode === 'text') {
      reset()
    }
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800" role="tablist" aria-label="Input source">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'text'}
          onClick={() => switchMode('text')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            mode === 'text'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          Paste text
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'pdf'}
          onClick={() => switchMode('pdf')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            mode === 'pdf'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          Upload PDF
        </button>
      </div>

      {mode === 'text' ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="word-counter-input" className="field-label">
              Text to count
            </label>
            {text.length > 0 && (
              <button
                type="button"
                className="btn-secondary px-2.5 py-1 text-xs"
                onClick={() => setText('')}
              >
                Clear
              </button>
            )}
          </div>
          <textarea
            id="word-counter-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste or type your text here…"
            className="field-input h-56 resize-y font-sans text-sm leading-relaxed"
          />
        </div>
      ) : (
        <div className="space-y-4">
          <Dropzone
            onFiles={handleFile}
            accept="application/pdf,.pdf"
            multiple={false}
            label="Drop a PDF here or click to browse"
            hint="Text is extracted locally in your browser"
            icon="fileText"
          />
          {file && (
            <div className="card flex items-center gap-3 p-3">
              <Icon name="fileText" className="h-5 w-5 text-brand-600" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
              <span className="text-xs text-slate-400">{formatBytes(file.size)}</span>
            </div>
          )}
          {running && progress && <Progress value={progress.value} message={progress.message} />}
          {error && (
            <Note type="error" title="Couldn’t read PDF">
              {error}
            </Note>
          )}
        </div>
      )}

      {stats && !running && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-live="polite">
          <StatCard label="Words" value={stats.words.toLocaleString()} />
          <StatCard label="Characters" value={stats.characters.toLocaleString()} />
          <StatCard label="No spaces" value={stats.charactersNoSpaces.toLocaleString()} />
          <StatCard label="Lines" value={stats.lines.toLocaleString()} />
          <StatCard label="Pages" value={stats.pages === null ? '—' : stats.pages.toLocaleString()} />
          <StatCard label="Reading time" value={stats.readingTime} />
        </div>
      )}
    </div>
  )
}
