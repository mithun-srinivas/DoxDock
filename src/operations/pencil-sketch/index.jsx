import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import ImageResult from '../../components/ImageResult.jsx'
import Icon from '../../components/Icon.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useLanguage } from '../../i18n/context.js'
import { formatBytes } from '../../lib/format.js'
import {
  DEFAULT_INTENSITY,
  DEFAULT_THRESHOLD,
  MAX_INTENSITY,
  MAX_THRESHOLD,
  MIN_INTENSITY,
  MIN_THRESHOLD,
  generatePencilSketch,
} from './helpers.js'

export default function PencilSketch() {
  const { t } = useLanguage()
  const [file, setFile] = useState(null)
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD)
  const [intensity, setIntensity] = useState(DEFAULT_INTENSITY)
  const { running, progress, error, result, run, reset } = useJob()

  const pick = (files) => {
    setFile(files[0] || null)
    reset()
  }

  const resetControls = () => {
    setThreshold(DEFAULT_THRESHOLD)
    setIntensity(DEFAULT_INTENSITY)
  }

  const go = () => {
    if (!file || running) return
    run((onProgress) =>
      generatePencilSketch(
        file,
        {
          threshold: Number(threshold),
          intensity: Number(intensity),
        },
        onProgress,
      ),
    )
  }

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        files={file ? [file] : []}
        accept="image/*"
        multiple={false}
        label={t('pick')}
        hint={t('formats')}
        icon="image"
      />

      {file && (
        <>
          <div className="card flex items-center gap-3 p-3">
            <Icon name="image" className="h-5 w-5 shrink-0 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 dark:text-slate-100">
              {file.name}
            </span>
            <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
              {formatBytes(file.size)}
            </span>
          </div>

          <div className="card space-y-4 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="field-label">{t('pencil-sketch.threshold')}</span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {threshold}
                  </span>
                </div>
                <input
                  type="range"
                  min={MIN_THRESHOLD}
                  max={MAX_THRESHOLD}
                  step={1}
                  value={threshold}
                  disabled={running}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-full accent-brand-600"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="field-label">{t('pencil-sketch.intensity')}</span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {Number(intensity).toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={MIN_INTENSITY}
                  max={MAX_INTENSITY}
                  step={0.1}
                  value={intensity}
                  disabled={running}
                  onChange={(e) => setIntensity(Number(e.target.value))}
                  className="w-full accent-brand-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn-primary" onClick={go} disabled={running}>
                <Icon name="pencil" className="h-4 w-4" />
                {t('pencil-sketch.action')}
              </button>

              <button
                type="button"
                className="btn-secondary"
                onClick={resetControls}
                disabled={running}
              >
                {t('pencil-sketch.reset')}
              </button>
            </div>
          </div>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title={t('pencil-sketch.error')}>
          {error}
        </Note>
      )}
      {result && !running && <ImageResult result={result} />}
    </div>
  )
}
