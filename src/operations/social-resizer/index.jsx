
import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import ImageResult from '../../components/ImageResult.jsx'
import { useJob } from '../../hooks/useJob.js'
import {
  decode,
  dimsOf,
  canvasToBlob,
  IMAGE_FORMATS_HINT,
} from '../../lib/imageCanvas.js'
import { formatFromType, outName } from '../../lib/imageFormat.js'
import { SOCIAL_PRESETS, calculateFit, calculateFill } from './helpers.js'

async function createSocialImage(file, preset, mode, background, onProgress) {
  onProgress?.(0.2, 'Decoding image…')

  const bitmap = await decode(file)

  try {
    const source = dimsOf(bitmap)
    const canvas = document.createElement('canvas')
    canvas.width = preset.width
    canvas.height = preset.height

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is not supported in this browser.')

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    onProgress?.(0.6, 'Resizing image…')

    if (mode === 'fit') {
      const area = calculateFit(
        source.width, source.height, preset.width, preset.height
      )

      ctx.drawImage(
        bitmap,
        area.x, area.y, area.width, area.height
      )
    } else {
      const crop = calculateFill(
        source.width, source.height, preset.width, preset.height
      )

      ctx.drawImage(
        bitmap,
        crop.x, crop.y, crop.width, crop.height,
        0, 0, preset.width, preset.height
      )
    }

    const format = formatFromType(file.type)
    const blob = await canvasToBlob(canvas, format, 0.92)

    onProgress?.(1, 'Done')

    return {
      blob,
      filename: outName(
        file.name,
        format,
        `-${preset.width}x${preset.height}`
      ),
      before: file.size,
      after: blob.size,
      width: preset.width,
      height: preset.height,
    }
  } finally {
    bitmap.close?.()
  }
}

export default function SocialResizer() {
  const [file, setFile] = useState(null)
  const [presetId, setPresetId] = useState(SOCIAL_PRESETS[0].id)
  const [mode, setMode] = useState('fit')
  const [background, setBackground] = useState('#ffffff')

  const { running, progress, error, result, run, reset } = useJob()

  const preset = SOCIAL_PRESETS.find((item) => item.id === presetId)

  const pick = (files) => {
    setFile(files[0])
    reset()
  }

  const resize = () => {
    if (!file || !preset) return

    run((onProgress) =>
      createSocialImage(file, preset, mode, background, onProgress)
    )
  }

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="image/*"
        multiple={false}
        label="Drop an image here or click to browse"
        hint={IMAGE_FORMATS_HINT}
        icon="image"
      />

      {file && (
        <>
          <div className="card flex items-center gap-3 p-3">
            <Icon name="image" className="h-5 w-5 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {file.name}
            </span>
          </div>

          <div className="card space-y-4 p-4">
            <label className="block space-y-1">
              <span className="field-label">Social media preset</span>
              <select
                className="field-input"
                value={presetId}
                onChange={(e) => {
                  setPresetId(e.target.value)
                  reset()
                }}
              >
                {SOCIAL_PRESETS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.width} × {item.height})
                  </option>
                ))}
              </select>
            </label>

            <p className="text-sm text-slate-500" aria-live="polite">
              Output dimensions: {preset.width} × {preset.height} px
            </p>

            <label className="block space-y-1">
              <span className="field-label">Resize mode</span>
              <select
                className="field-input"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value)
                  reset()
                }}
              >
                <option value="fit">Fit — show entire image</option>
                <option value="fill">Fill — crop to fill</option>
              </select>
            </label>

            {mode === 'fit' && (
              <label className="flex items-center gap-3 text-sm">
                <span className="field-label">Background colour</span>
                <input
                  type="color"
                  value={background}
                  onChange={(e) => setBackground(e.target.value)}
                  aria-label="Letterbox background colour"
                  className="h-9 w-12 cursor-pointer rounded border border-slate-300"
                />
              </label>
            )}
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={resize}
            disabled={running}
          >
            <Icon name="resize" className="h-4 w-4" />
            Resize Image
          </button>
        </>
      )}

      {running && progress && (
        <Progress value={progress.value} message={progress.message} />
      )}

      {error && <Note type="error" title="Resize failed">{error}</Note>}

      {result && !running && <ImageResult result={result} />}
    </div>
  )
}
