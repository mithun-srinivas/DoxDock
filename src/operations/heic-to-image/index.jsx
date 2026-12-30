import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import FileList from '../../components/FileList.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import ImageResult from '../../components/ImageResult.jsx'
import ResultGallery from '../../components/ResultGallery.jsx'
import { useJob } from '../../hooks/useJob.js'
import { dedupeFiles } from '../../lib/dedupeFiles.js'
import { convertHeicBatch } from './helpers.js'

export default function HeicToImage() {
  const [files, setFiles] = useState([])
  const [format, setFormat] = useState('jpeg')
  const [quality, setQuality] = useState(0.9)
  const { running, progress, error, result, run, reset } = useJob()

  const addFiles = (incoming) => {
    setFiles((prev) => [...prev, ...dedupeFiles(prev, incoming).unique])
    reset()
  }

  const removeFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
    reset()
  }

  const clearFiles = () => {
    setFiles([])
    reset()
  }

  const go = () =>
    run((p) => convertHeicBatch(files, { format, quality: Number(quality) }, p))

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={addFiles}
        files={files}
        accept=".heic,.heif,image/heic,image/heif"
        multiple
        label="Drop HEIC/HEIF photos here or click to browse"
        hint="HEIC or HEIF — single photo or batch"
      />

      {files.length > 0 && (
        <>
          <FileList
            files={files}
            onRemove={removeFile}
            onClear={clearFiles}
            icon="image"
          />

          <div className="card p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="field-label">Convert to</span>
                <select
                  className="field-input"
                  value={format}
                  onChange={(e) => {
                    setFormat(e.target.value)
                    reset()
                  }}
                >
                  <option value="jpeg">JPEG (.jpg)</option>
                  <option value="png">PNG (.png)</option>
                </select>
              </label>

              {format === 'jpeg' && (
                <label className="space-y-1">
                  <span className="field-label">
                    Quality: {Math.round(quality * 100)}%
                  </span>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={quality}
                    onChange={(e) => {
                      setQuality(e.target.value)
                      reset()
                    }}
                    className="w-full accent-brand-600"
                  />
                </label>
              )}
            </div>
          </div>

          <button type="button" className="btn-primary" onClick={go} disabled={running}>
            <Icon name="convert" className="h-4 w-4" />
            {files.length === 1 ? 'Convert' : `Convert ${files.length} files`}
          </button>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Conversion failed">
          {error}
        </Note>
      )}
      {result && !running && (
        result.length === 1 ? (
          <ImageResult result={result[0]} />
        ) : (
          <ResultGallery results={result} zipName="heic-converted.zip" />
        )
      )}
    </div>
  )
}
