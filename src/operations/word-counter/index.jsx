import { useRef, useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import { useJob } from '../../hooks/useJob.js'
import { extractPdfText } from '../../lib/extractText.js'
import { countText } from './helpers.js'

export default function WordCounter() {
  const [text, setText] = useState('')
  const { running, progress, error, run, reset } = useJob()
  const latestJob = useRef(0)
  const counts = countText(text)

  const pick = async (files) => {
    const job = ++latestJob.current
    setText('')
    const extracted = await run(async (onProgress) => {
      const pages = await extractPdfText(files[0], onProgress)
      const joined = pages.filter(Boolean).join('\n')
      if (!joined) throw new Error('No text found. This may be a scanned or image-only PDF.')
      return joined
    })
    // Ignore an old PDF that finishes after a newer choice.
    if (extracted && job === latestJob.current) setText(extracted)
  }

  const clear = () => {
    latestJob.current++
    reset()
    setText('')
  }

  const stats = [
    ['Words', counts.words],
    ['Characters', counts.characters],
    ['Without spaces', counts.charactersNoSpaces],
    ['Lines', counts.lines],
    ['Reading time', `${counts.readingMinutes} min`],
  ]

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="application/pdf,.pdf"
        multiple={false}
        label="Drop a PDF here or click to browse"
        icon="fileText"
      />

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Couldn’t read this PDF">
          {error}
        </Note>
      )}

      <label className="block space-y-1">
        <span className="field-label">Or type or paste your text</span>
        <textarea
          className="field-input min-h-48"
          value={text}
          onChange={(e) => {
            latestJob.current++
            reset()
            setText(e.target.value)
          }}
        />
      </label>

      <dl className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-5">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="field-label">{label}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <button type="button" className="btn-secondary" onClick={clear} disabled={!text && !running}>
        Clear
      </button>
    </div>
  )
}
