import { useState } from 'react'
import { useJob } from '../../hooks/useJob.js'
import Dropzone from '../../components/Dropzone.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { CopyButton, JobStatus } from '../../components/ToolFields.jsx'
import { formatBytes } from '../../lib/format.js'
import { decodeUri, encode } from './helpers.js'
export default function Base64() {
  const job = useJob()
  const [value, setValue] = useState('')
  const uri = job.result?.uri ?? value
  return (
    <div className="space-y-4">
      <Dropzone
        multiple={false}
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        label="Choose an image to encode"
        hint="PNG, JPEG, WebP or SVG"
        onFiles={([file]) => {
          setValue('')
          job.run(async () => ({ uri: await encode(file), size: file.size }))
        }}
      />
      <label className="field-label">
        Image Data URI
        <textarea
          spellCheck={false}
          placeholder="Paste a data:image/… URI to decode"
          disabled={job.running}
          className="field-input h-48 break-all font-mono text-xs"
          value={uri}
          onChange={(e) => {
            job.reset()
            setValue(e.target.value)
          }}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {uri && (
          <CopyButton key={uri.length} value={uri}>
            Copy URI
          </CopyButton>
        )}
        <button
          className="btn-primary"
          disabled={!uri.trim() || job.running}
          onClick={() => {
            setValue(uri)
            job.run(() => decodeUri(uri))
          }}
        >
          Decode image
        </button>
        {job.result?.uri && (
          <span className="text-sm">
            {formatBytes(job.result.size)} image · {formatBytes(uri.length)} URI
          </span>
        )}
      </div>
      <JobStatus job={job} />
      {job.result?.blob && <DownloadButton result={job.result} />}
    </div>
  )
}
