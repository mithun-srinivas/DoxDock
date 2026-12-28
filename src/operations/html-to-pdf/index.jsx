import { useState, useCallback } from 'react'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
import { useSharedFile } from '../../lib/share.js'
import { formatCharCount } from '../../lib/format.js'
import { htmlToPdf } from './helpers.js'

const SAMPLE = `<h1>DoxDock</h1>
<p>Everything runs <strong>in your browser</strong> — no uploads.</p>
<h2>List</h2>
<ul>
  <li>First item</li>
  <li>Second item with <em>emphasis</em></li>
</ul>
<blockquote>Approximate layout, real privacy.</blockquote>`

export default function HtmlToPdf() {
  const [text, setText] = useState('')
  const [pageSize, setPageSize] = useState('A4')
  const [fontSize, setFontSize] = useState(11)
  const { running, progress, error, result, run } = useJob()
  const { trackFiles } = useRecentFiles()
  const [sourceFile, setSourceFile] = useState(null)

  const handleFiles = useCallback((files) => {
    const file = files[0]
    if (!file) return

    file.text().then((content) => {
      setText(content)
      setSourceFile(file)
    })
  }, [])

  useSharedFile(handleFiles)

  const loadFile = (e) => {
    const file = e.target.files?.[0]

    if (file) {
      handleFiles([file])
    }

    e.target.value = ''
  }
  const go = async () => {
    const output = await run((p) =>
      htmlToPdf(
        text,
        { pageSize, fontSize: Number(fontSize) },
        p,
      ).then((blob) => ({
        blob,
        filename: 'document.pdf',
      })),
    )

    if (output && sourceFile) {
      await trackFiles([sourceFile], 'html-to-pdf')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn-secondary cursor-pointer">
          <Icon name="upload" className="h-4 w-4" />
          Load .html file
          <input type="file" accept=".html,.htm,text/html" className="sr-only" onChange={loadFile} />
        </label>
        <button type="button" className="btn-ghost" onClick={() => setText(SAMPLE)}>
          Insert sample
        </button>
      </div>

      <label className="block space-y-1">
        <span className="field-label">HTML</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="<h1>Type or paste HTML here…</h1>"
          className="field-input h-72 font-mono text-sm leading-relaxed"
          spellCheck={false}
        />
        <span className="block text-right text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
          {formatCharCount(text)}
        </span>
      </label>

      <div className="card p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="field-label">Page size</span>
            <select className="field-input" value={pageSize} onChange={(e) => setPageSize(e.target.value)}>
              <option value="A4">A4</option>
              <option value="Letter">Letter</option>
              <option value="Legal">Legal</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="field-label">Base font size: {fontSize}pt</span>
            <input type="range" min="9" max="14" value={fontSize} onChange={(e) => setFontSize(e.target.value)} className="w-full accent-brand-600" />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" onClick={go} disabled={running || !text.trim()}>
          <Icon name="code" className="h-4 w-4" />
          Create PDF
        </button>
        {result && <DownloadButton result={result} />}
      </div>

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && <Note type="error" title="Couldn’t create the PDF">{error}</Note>}
    </div>
  )
}
