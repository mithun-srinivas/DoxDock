import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Note from '../../components/Note.jsx'
import { scanPdf, redactPdf } from './redact.js'

const LABELS = { aadhaar: 'Aadhaar', pan: 'PAN', card: 'Cards', email: 'Emails', phone: 'Phones' }

export default function AutoRedactPdf() {
  const [file, setFile] = useState(null)
  const [scan, setScan] = useState(null)
  const [off, setOff] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const attempt = async (task) => {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const pick = ([next]) => {
    setScan(null)
    setOff([])
    if (!/\.pdf$/i.test(next.name)) {
      setFile(null)
      setError('Please choose a PDF file.')
      return
    }
    setFile(next)
    attempt(async () => setScan(await scanPdf(next)))
  }

  const selected = scan?.matches.filter((m) => !off.includes(m.type)) ?? []

  const download = () =>
    attempt(async () => {
      const url = URL.createObjectURL(await redactPdf(file, selected))
      const link = document.createElement('a')
      link.href = url
      link.download = file.name.replace(/\.pdf$/i, '-redacted.pdf')
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
      />
      {busy && <p className="text-sm">Working…</p>}
      {error && (
        <Note type="error" title="Couldn’t redact">
          {error}
        </Note>
      )}
      {scan && (
        <div className="card space-y-3 p-4">
          <p className="text-sm font-medium">
            {file.name}: {scan.matches.length} items found
          </p>
          {Object.entries(LABELS).map(([type, label]) => {
            const found = scan.matches.filter((m) => m.type === type)
            if (!found.length) return null
            return (
              <label key={type} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!off.includes(type)}
                  onChange={() => setOff(off.includes(type) ? off.filter((t) => t !== type) : [...off, type])}
                />
                <span>
                  {label} ({found.length}): {found.map((m) => `${m.value} (p${m.page})`).join(', ')}
                </span>
              </label>
            )
          })}
          {scan.emptyPages > 0 && (
            <Note type="warning" title="Some pages have no text">
              Scanned pages can’t be searched, so nothing on them will be redacted.
            </Note>
          )}
          <Note type="warning" title="Check the result">
            Detection is best-effort. The output is image-only, so its text is no longer selectable.
          </Note>
          <button
            type="button"
            className="btn-primary"
            onClick={download}
            disabled={busy || !selected.length}
          >
            Redact and download
          </button>
        </div>
      )}
    </div>
  )
}
