import { useState } from 'react'
import Dropzone from './Dropzone.jsx'
import ToolFields, { JobStatus } from './ToolFields.jsx'
import DownloadButton from './DownloadButton.jsx'
import ImageResult from './ImageResult.jsx'
import Note from './Note.jsx'
import { useJob } from '../hooks/useJob.js'
import { usePdfPageCount } from '../hooks/usePdfPageCount.js'
import { baseName, formatBytes } from '../lib/format.js'

export default function PdfOperation({ action, convert, suffix, fields, defaults = {}, image = false }) {
  const [file, setFile] = useState(null)
  const [values, set] = useState(defaults)
  const { pageCount } = usePdfPageCount(file)
  const job = useJob()
  function go() {
    job.run(async (progress) => {
      const blob = await convert(file, values, progress)
      return { blob, filename: baseName(file.name) + '-' + suffix + (image ? '.png' : '.pdf') }
    })
  }
  return (
    <div className="space-y-4">
      <Dropzone
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
        onFiles={([f]) => {
          setFile(f)
          job.reset()
        }}
      />
      {file && (
        <>
          <div className="card flex items-center justify-between gap-2 p-3 text-sm">
            <span className="truncate">{file.name}</span>
            <span className="shrink-0">
              {formatBytes(file.size)}
              {pageCount ? ' · ' + pageCount + (pageCount === 1 ? ' page' : ' pages') : ''}
            </span>
          </div>
          {image && pageCount > 15 && (
            <Note type="warning">
              Long PDFs may exceed browser image limits. Choose a lower scale or split the PDF first.
            </Note>
          )}
          {fields && (
            <div className="card p-4">
              <ToolFields
                fields={fields}
                values={values}
                onChange={(v) => {
                  job.reset()
                  set(v)
                }}
              />
            </div>
          )}
          <button className="btn-primary" disabled={job.running} onClick={go}>
            {action}
          </button>
        </>
      )}
      <JobStatus job={job} />
      {job.result &&
        (image ? (
          <ImageResult result={job.result} />
        ) : (
          <DownloadButton result={job.result} label="Download PDF" />
        ))}
    </div>
  )
}
