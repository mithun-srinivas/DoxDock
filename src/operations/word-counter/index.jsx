import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import { useJob } from '../../hooks/useJob.js'
import { extractPdfText } from '../../lib/extractText.js'
import { JobStatus } from '../../components/ToolFields.jsx'
import Note from '../../components/Note.jsx'
import { count } from './helpers.js'
export default function WordCounter() {
  const job = useJob()
  const [text, setText] = useState('')
  const data = job.result ?? count(text ? text.split('\f') : [])
  return (
    <div className="space-y-4">
      <Dropzone
        multiple={false}
        accept="application/pdf,.pdf"
        label="Choose a PDF to count"
        onFiles={([file]) => {
          setText('')
          job.run(async (progress) => count(await extractPdfText(file, progress)))
        }}
      />
      <label className="field-label">
        Or paste text
        <textarea
          className="field-input h-40"
          value={text}
          onChange={(e) => {
            job.reset()
            setText(e.target.value)
          }}
        />
      </label>
      <JobStatus job={job} />
      {job.result && !data.characters && <Note>No selectable text found. Scans need OCR first.</Note>}
      <dl aria-live="polite" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {Object.entries(data).map(([key, value]) => (
          <div key={key} className="card p-4">
            <dt className="text-sm capitalize">{key === 'minutes' ? 'Reading time' : key}</dt>
            <dd className="text-2xl font-semibold">
              {value.toLocaleString()}
              {key === 'minutes' ? ' min' : ''}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs">
        Estimated at 200 words per minute. Characters include spaces. Form feeds separate pages in pasted
        text.
      </p>
    </div>
  )
}
