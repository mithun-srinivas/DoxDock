import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { baseName } from '../../lib/format.js'
import ToolFields, { JobStatus } from '../../components/ToolFields.jsx'
import { textPdf } from './helpers.js'
const fields = {
  paper: { label: 'Page size', choices: { A4: 'A4', Letter: 'Letter', Legal: 'Legal' } },
  family: { label: 'Font', choices: { serif: 'Serif', monospace: 'Monospace' } },
  size: { label: 'Font size (pt)', min: 6, max: 72 },
  margin: { label: 'Margin (mm)', min: 0, max: 90 },
}
export default function TextPdf() {
  const [values, set] = useState({ paper: 'A4', family: 'serif', margin: 18, size: 12 })
  const [text, setText] = useState(null)
  const input = useJob()
  const job = useJob()
  const content = text ?? input.result?.text ?? ''
  function pick([file]) {
    job.reset()
    setText(null)
    input.run(async () => ({ name: baseName(file.name), text: await file.text() }))
  }
  return (
    <div className="space-y-4">
      <Dropzone multiple={false} label="Choose a UTF-8 text file" accept="text/plain,.txt" onFiles={pick} />
      <JobStatus job={input} />
      <label className="field-label">
        Plain text
        <textarea
          className="field-input h-40"
          value={content}
          disabled={input.running}
          onChange={(e) => {
            job.reset()
            setText(e.target.value)
          }}
        />
      </label>
      <ToolFields
        fields={fields}
        values={values}
        onChange={(v) => {
          set(v)
          job.reset()
        }}
      />
      <p className="text-xs">
        Lines outside the built-in font’s character set are saved as images using local fonts.
      </p>
      <button
        className="btn-primary"
        disabled={job.running || !content.trim()}
        onClick={() =>
          job.run(async (progress) => ({
            blob: await textPdf(content, values, progress),
            filename: (input.result?.name || 'text') + '.pdf',
          }))
        }
      >
        Create PDF
      </button>
      <JobStatus job={job} />
      <DownloadButton result={job.result} label="Download PDF" />
    </div>
  )
}
