import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import ImageResult from '../../components/ImageResult.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { formatBytes } from '../../lib/format.js'
import { convertSvg } from './helpers.js'

const SCALES = [1, 2, 3, 4]

export default function SvgToImage() {
  const [file, setFile] = useState(null)
  const [format, setFormat] = useState('png')
  const [scale, setScale] = useState(2)
  const [quality, setQuality] = useState(0.92)
  const [transparent, setTransparent] = useState(true)
  const [background, setBackground] = useState('#ffffff')
  const { running, progress, error, result, run, reset } = useJob()

  const pick = (files) => {
    setFile(files[0])
    reset()
  }

  const go = () =>
    run((p) =>
      convertSvg(
        file,
        {
          format,
          scale: Number(scale),
          quality: Number(quality),
          transparent,
          background,
        },
        p,
      ),
    )

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept=".svg,image/svg+xml"
        multiple={false}
        label="Drop an SVG here or click to browse"
        hint="SVG files only — scripts and unsafe markup are stripped automatically"
        icon="code"
      />

      {file && (
        <>
          <div className="card flex items-center gap-3 p-3">
            <Icon name="code" className="h-5 w-5 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
            <span className="text-xs text-slate-400">{formatBytes(file.size)}</span>
          </div>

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
                  <option value="png">PNG</option>
                  <option value="jpeg">JPEG</option>
                  <option value="webp">WebP</option>
                  <option value="pdf">PDF</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="field-label">Resolution scale</span>
                <select
                  className="field-input"
                  value={scale}
                  onChange={(e) => setScale(Number(e.target.value))}
                >
                  {SCALES.map((s) => (
                    <option key={s} value={s}>
                      {s}x
                    </option>
                  ))}
                </select>
              </label>

              {(format === 'jpeg' || format === 'webp') && (
                <label className="space-y-1">
                  <span className="field-label">Quality: {Math.round(quality * 100)}%</span>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="w-full accent-brand-600"
                  />
                </label>
              )}

              {format !== 'jpeg' && (
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input
                    type="checkbox"
                    checked={transparent}
                    onChange={(e) => setTransparent(e.target.checked)}
                    className="accent-brand-600"
                  />
                  <span>Keep transparent background</span>
                </label>
              )}

              {(format === 'jpeg' || !transparent) && (
                <label className="space-y-1">
                  <span className="field-label">Background color</span>
                  <input
                    type="color"
                    value={background}
                    onChange={(e) => setBackground(e.target.value)}
                    className="h-10 w-full cursor-pointer rounded border border-slate-300 bg-transparent p-1 dark:border-slate-700"
                  />
                </label>
              )}
            </div>
          </div>

          <button type="button" className="btn-primary" onClick={go} disabled={running}>
            <Icon name="convert" className="h-4 w-4" />
            Convert
          </button>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Conversion failed">
          {error}
        </Note>
      )}
      {result && !running && (result.isPdf ? <DownloadButton result={result} /> : <ImageResult result={result} />)}
    </div>
  )
}