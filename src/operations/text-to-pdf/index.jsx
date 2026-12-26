import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Note from '../../components/Note.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { baseName } from '../../lib/format.js'
import { textToPdf } from './helpers.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
export default function TextToPdf() {
  const [text, setText] = useState('')
  const [name, setName] = useState('text')
  const [opts, setOpts] = useState({ size: 'a4', margin: 20, fontSize: 11, font: 'mono' })
  const [sourceFile, setSourceFile] = useState(null)
  const { trackFiles } = useRecentFiles()
  const { running, error, result, run, reset } = useJob()

  const set = (key) => (e) => {
    setOpts({ ...opts, [key]: e.target.value })
    reset()
  }

  const pick = async (files) => {
    reset()
    setSourceFile(files[0])
    setName(baseName(files[0].name))
    setText(await files[0].text())
  }

  const go = async () => {
    const output = await run(async () => ({
      blob: textToPdf(text, opts),
      filename: `${name}.pdf`,
    }))

    if (output && sourceFile) {
      await trackFiles([sourceFile], 'text-to-pdf')
    }
  }
  return (
    <div className="space-y-6">
      <Dropzone onFiles={pick} accept="text/plain,.txt" multiple={false} label="Drop a .txt file here or click to browse" />

      <label className="block space-y-1">
        <span className="field-label">Or paste your text</span>
        <textarea
          className="field-input min-h-48 font-mono"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setSourceFile(null)
            reset()
          }}
        />
      </label>

      <div className="card grid gap-4 p-4 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="field-label">Page size</span>
          <select className="field-input" value={opts.size} onChange={set('size')}>
            <option value="a4">A4</option>
            <option value="letter">Letter</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="field-label">Font</span>
          <select className="field-input" value={opts.font} onChange={set('font')}>
            <option value="mono">Monospace</option>
            <option value="serif">Serif</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="field-label">Margin (mm)</span>
          <input className="field-input" type="number" min="0" max="50" value={opts.margin} onChange={set('margin')} />
        </label>
        <label className="space-y-1">
          <span className="field-label">Font size (pt)</span>
          <input className="field-input" type="number" min="6" max="36" value={opts.fontSize} onChange={set('fontSize')} />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" onClick={go} disabled={running || !text.trim()}>
          Create PDF
        </button>
        {result && <DownloadButton result={result} />}
      </div>

      {error && <Note type="error" title="Could not create PDF">{error}</Note>}
    </div>
  )
}
