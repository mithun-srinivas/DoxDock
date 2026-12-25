import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import { useJob } from '../../hooks/useJob.js'
import { downloadText } from '../../lib/download.js'
import ToolFields, { CopyButton, JobStatus } from '../../components/ToolFields.jsx'
import { convert } from './helpers.js'
export default function Ascii() {
  const job = useJob()
  const [file, setFile] = useState(null)
  const [values, set] = useState({ width: 80, invert: false })
  return (
    <div className="space-y-4">
      <Dropzone
        multiple={false}
        accept="image/*"
        label={file?.name || 'Choose an image'}
        onFiles={([f]) => {
          job.reset()
          setFile(f)
        }}
      />
      <ToolFields
        fields={{
          width: { label: 'Columns', min: 10, max: 300 },
          invert: { type: 'checkbox', label: 'Invert brightness' },
        }}
        values={values}
        onChange={(v) => {
          job.reset()
          set(v)
        }}
      />
      <button
        className="btn-primary"
        disabled={!file || job.running}
        onClick={() => job.run(() => convert(file, values.width, values.invert))}
      >
        Create ASCII art
      </button>
      <JobStatus job={job} />
      {job.result && (
        <>
          <pre
            tabIndex={0}
            aria-label="ASCII art"
            className="max-h-96 overflow-auto rounded-xl bg-white p-3 font-mono text-xs leading-none text-black"
          >
            {job.result}
          </pre>
          <div className="flex flex-wrap gap-3">
            <CopyButton value={job.result} />
            <button className="btn-primary" onClick={() => downloadText(job.result, 'ascii-art.txt')}>
              Download .txt
            </button>
          </div>
        </>
      )}
    </div>
  )
}
