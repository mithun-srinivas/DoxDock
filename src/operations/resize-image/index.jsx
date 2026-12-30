import { useState, useEffect } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import ImageResult from '../../components/ImageResult.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
import { formatBytes } from '../../lib/format.js'
import { decode, dimsOf, IMAGE_FORMATS_HINT } from '../../lib/imageCanvas.js'
import { resizeImage } from './helpers.js'
import { useOperationSettings } from '../../hooks/useOperationSettings.js'
import OperationSettingsReset from '../../components/OperationSettingsReset.jsx'

const DEFAULT_SETTINGS = { mode: 'dimensions', width: '', height: '', percent: 50, keepAspect: true, format: 'keep' }
const SETTING_VALIDATORS = {
  mode: (value) => ['dimensions', 'percent'].includes(value),
  width: (value) => value === '' || (Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 20000),
  height: (value) => value === '' || (Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 20000),
  percent: (value) => Number.isInteger(Number(value)) && Number(value) >= 5 && Number(value) <= 200,
  keepAspect: (value) => typeof value === 'boolean',
  format: (value) => ['keep', 'jpeg', 'png', 'webp'].includes(value),
}

export default function ResizeImage() {
  const [file, setFile] = useState(null)
  const [srcDims, setSrcDims] = useState(null)
  const [settings, updateSettings, resetSettings] = useOperationSettings('resize-image', DEFAULT_SETTINGS, SETTING_VALIDATORS)
  const { mode, width, height, percent, keepAspect, format } = settings
  const setMode = (mode) => updateSettings({ mode })
  const setWidth = (width) => updateSettings({ width })
  const setHeight = (height) => updateSettings({ height })
  const setPercent = (percent) => updateSettings({ percent })
  const setKeepAspect = (keepAspect) => updateSettings({ keepAspect })
  const setFormat = (format) => updateSettings({ format })
  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()

  const pick = async (files) => {
    const f = files[0]
    setFile(f)
    reset()
    setSrcDims(null)
    try {
      const bmp = await decode(f)
      const d = dimsOf(bmp)
      setSrcDims(d)
      if (!width) setWidth(String(d.width))
      if (!height) setHeight(String(d.height))
      bmp.close?.()
    } catch {
      /* ignore, error surfaces on run */
    }
  }

  // keep height in sync with width when aspect locked, including after the image is replaced
  useEffect(() => {
    if (mode === 'dimensions' && keepAspect && srcDims && width) {
      setHeight(String(Math.round((srcDims.height / srcDims.width) * Number(width))))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, keepAspect, srcDims, mode])

  const go = async () => {
    const output = await run((p) =>
      resizeImage(file, {
        mode,
        width,
        height,
        percent: Number(percent),
        keepAspect,
        format,
      }, p)
    )

    if (output) {
      await trackFiles([file], 'resize-image')
    }
  }

  return (
    <div className="space-y-6">
      <Dropzone onFiles={pick} accept="image/*" multiple={false} label="Drop an image here or click to browse" hint={IMAGE_FORMATS_HINT} icon="image" />

      {file && (
        <>
          <div className="card flex items-center gap-3 p-3">
            <Icon name="image" className="h-5 w-5 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
            <span className="text-xs text-slate-400">
              {srcDims ? `${srcDims.width}×${srcDims.height} · ` : ''}
              {formatBytes(file.size)}
            </span>
          </div>

          <div className="card space-y-4 p-4">
            <label className="block space-y-1">
              <span className="field-label">Resize by</span>
              <select className="field-input" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="dimensions">Pixel dimensions</option>
                <option value="percent">Percentage</option>
              </select>
            </label>

            {mode === 'dimensions' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="field-label">Width (px)</span>
                  <input type="number" min="1" className="field-input" value={width} onChange={(e) => setWidth(e.target.value)} />
                </label>
                <label className="space-y-1">
                  <span className="field-label">Height (px)</span>
                  <input type="number" min="1" className="field-input" value={height} onChange={(e) => setHeight(e.target.value)} disabled={keepAspect} />
                </label>
              </div>
            ) : (
              <label className="space-y-1">
                <span className="field-label">Scale: {percent}%</span>
                <input type="range" min="5" max="200" value={percent} onChange={(e) => setPercent(e.target.value)} className="w-full accent-brand-600" />
              </label>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={keepAspect} onChange={(e) => setKeepAspect(e.target.checked)} />
                Keep aspect ratio
              </label>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-slate-500">Format</span>
                <select className="field-input py-1" value={format} onChange={(e) => setFormat(e.target.value)}>
                  <option value="keep">Keep</option>
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                  <option value="webp">WebP</option>
                </select>
              </label>
            </div>
            <OperationSettingsReset onReset={resetSettings} />
          </div>

          <button type="button" className="btn-primary" onClick={go} disabled={running}>
            <Icon name="resize" className="h-4 w-4" />
            Resize
          </button>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && <Note type="error" title="Resize failed">{error}</Note>}
      {result && !running && <ImageResult result={result} />}
    </div>
  )
}
