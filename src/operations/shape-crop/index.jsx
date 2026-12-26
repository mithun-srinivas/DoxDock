import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import ImageResult from '../../components/ImageResult.jsx'
import { useJob } from '../../hooks/useJob.js'
import { IMAGE_FORMATS_HINT } from '../../lib/imageCanvas.js'
import { cropShape } from './cropShape.js'

const SHAPES = [
  ['circle', 'Circle'],
  ['rounded', 'Rounded corners'],
]

export default function ShapeCrop() {
  const [file, setFile] = useState(null)
  const [shape, setShape] = useState('circle')
  const [percent, setPercent] = useState(20)
  const { running, error, result, run, reset } = useJob()

  // Changing the image or a setting removes the old result.
  const change = (setter) => (value) => {
    reset()
    setter(value)
  }

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={(files) => change(setFile)(files[0])}
        accept="image/*"
        multiple={false}
        label="Drop an image here or click to browse"
        hint={IMAGE_FORMATS_HINT}
        icon="image"
      />

      {file && (
        <>
          <div className="card space-y-4 p-4">
            <p className="text-sm">{file.name}</p>
            <fieldset className="flex flex-wrap gap-4">
              <legend className="field-label">Shape</legend>
              {SHAPES.map(([value, label]) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="shape"
                    checked={shape === value}
                    onChange={() => change(setShape)(value)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            {shape === 'rounded' && (
              <label className="block space-y-1">
                <span className="field-label">Corner roundness: {percent}%</span>
                <input
                  type="range"
                  className="w-full"
                  min="0"
                  max="100"
                  value={percent}
                  onChange={(e) => change(setPercent)(Number(e.target.value))}
                />
              </label>
            )}
          </div>

          <button
            type="button"
            className="btn-primary"
            disabled={running}
            onClick={() => run(() => cropShape(file, shape, percent))}
          >
            <Icon name="crop" className="h-4 w-4" />
            Crop
          </button>
        </>
      )}

      {error && (
        <Note type="error" title="Crop failed">
          {error}
        </Note>
      )}
      {result && !running && <ImageResult result={result} />}
    </div>
  )
}
