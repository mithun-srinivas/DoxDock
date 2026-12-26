import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import { formatBytes } from '../../lib/format.js'
import { inspectPdf } from './helpers.js'

function DetailRow({ label, value }) {
  return (
    <div className="flex flex-col gap-1 border-b border-slate-200 py-2 last:border-0 dark:border-slate-700 sm:flex-row sm:justify-between sm:gap-4">
      <dt className="text-sm text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="break-words text-sm font-medium text-slate-800 dark:text-slate-100 sm:text-right">{value}</dd>
    </div>
  )
}

export default function PdfInspector() {
  const [file, setFile] = useState(null)
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)

  const pick = async (files) => {
    const selected = files[0]
    setFile(selected)
    setReport(null)
    setError('')
    if (!selected) return

    setRunning(true)
    try {
      setReport(await inspectPdf(selected))
    } catch (err) {
      setError(err.message || 'Could not inspect this PDF.')
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="space-y-6">
      <Note type="info">
        Inspection is read-only. Your PDF is processed in this browser and is never uploaded or modified.
      </Note>
      <Dropzone
        onFiles={pick}
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
        hint="Choose a PDF to inspect its properties."
      />

      {file && (
        <div className="card flex items-center gap-3 p-3">
          <Icon name="fileText" className="h-5 w-5 text-brand-600" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">{formatBytes(file.size)}</span>
        </div>
      )}

      {running && <p role="status" className="text-sm text-slate-500 dark:text-slate-400">Inspecting PDF locally…</p>}
      {error && <Note type="error" title="Inspection failed">{error}</Note>}

      {report && (
        <section className="card space-y-4 p-4" aria-label="PDF inspection results">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">PDF summary</h2>
          <dl>
            <DetailRow label="File size" value={formatBytes(file.size)} />
            <DetailRow label="PDF version" value={report.version} />
            <DetailRow label="Pages" value={report.pageCount ?? 'Unavailable — password required'} />
            <DetailRow label="Encryption" value={report.encrypted ? 'Encrypted' : 'Not detected'} />
            <DetailRow label="Embedded fonts" value={report.fonts.length ? report.fonts.join(', ') : 'None detected'} />
          </dl>

          <details className="group rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <summary className="cursor-pointer rounded font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:text-slate-100 dark:focus-visible:ring-offset-slate-900">
              Page information ({report.pages.length})
            </summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr><th scope="col" className="py-2 pr-3">Page</th><th scope="col" className="py-2 pr-3">Size (pt)</th><th scope="col" className="py-2 pr-3">Orientation</th><th scope="col" className="py-2">Rotation</th></tr>
                </thead>
                <tbody>
                  {report.pages.map((page) => (
                    <tr key={page.pageNumber} className="border-t border-slate-200 dark:border-slate-700">
                      <th scope="row" className="py-2 pr-3 font-medium">{page.pageNumber}</th>
                      <td className="py-2 pr-3">{page.width} × {page.height}</td>
                      <td className="py-2 pr-3">{page.orientation}</td>
                      <td className="py-2">{page.rotation}°</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <details className="group rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <summary className="cursor-pointer rounded font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:text-slate-100 dark:focus-visible:ring-offset-slate-900">
              Document metadata ({report.metadata.length})
            </summary>
            <dl className="mt-3">
              {report.metadata.length ? report.metadata.map((item) => <DetailRow key={item.key} label={item.label} value={item.value} />) : <p className="py-2 text-sm text-slate-500 dark:text-slate-400">No metadata found.</p>}
            </dl>
          </details>
        </section>
      )}
    </div>
  )
}
