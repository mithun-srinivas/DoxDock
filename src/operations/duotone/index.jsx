import { useEffect, useId, useRef, useState } from 'react'
import DownloadButton from '../../components/DownloadButton.jsx'
import Dropzone from '../../components/Dropzone.jsx'
import Note from '../../components/Note.jsx'
import Progress from '../../components/Progress.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useLanguage } from '../../i18n/context.js'
import { applyDuotone, exportDuotone, loadPreview } from './helpers.js'

function ColourPicker({ label, value, onChange, disabled }) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="color"
          className="h-11 w-20 cursor-pointer rounded-md bg-transparent"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
        />
        <span className="font-mono text-sm uppercase">{value}</span>
      </div>
    </div>
  )
}

export default function DuotoneImage() {
  const { t } = useLanguage()
  const [shadow, setShadow] = useState('#172554')
  const [highlight, setHighlight] = useState('#fcd34d')
  const previewRef = useRef(null)
  const { running: loading, result: source, run: load, error: loadError, setError: setLoadError } = useJob()
  const { running, progress, error, result, run, reset } = useJob()
  const pixels = source?.pixels

  const pick = ([file]) => {
    reset()
    load(async () => ({ file, pixels: await loadPreview(file) }))
  }

  useEffect(() => {
    if (!pixels || loadError) return
    const canvas = previewRef.current
    const frame = requestAnimationFrame(() => {
      try {
        const ctx = canvas.getContext('2d')
        const output = applyDuotone(pixels.data, shadow, highlight)
        ctx.putImageData(new ImageData(output, pixels.width, pixels.height), 0, 0)
      } catch (err) {
        setLoadError(err)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [pixels, shadow, highlight, loadError, setLoadError])

  const exportImage = () => {
    if (running) return
    run((onProgress) => exportDuotone(source.file, shadow, highlight, onProgress))
  }

  return (
    <div className="space-y-6">
      <Dropzone onFiles={pick} accept="image/*" multiple={false} label={t('pick')} hint={t('formats')} />
      {loading && <Progress message={t('duotone.loading')} />}
      {loadError && <Note type="error">{t('duotone.loadError')}</Note>}

      {pixels && !loadError && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="card min-w-0 space-y-3 p-4">
            <h3 className="font-semibold">{t('duotone.preview')}</h3>
            <canvas
              ref={previewRef}
              width={pixels.width}
              height={pixels.height}
              role="img"
              aria-label={t('duotone.preview')}
              className="mx-auto max-h-96 max-w-full object-contain"
            />
            <p className="truncate text-sm text-slate-500 dark:text-slate-400">{source.file.name}</p>
          </div>
          <div className="card space-y-5 p-4">
            <ColourPicker
              label={t('duotone.shadow')}
              value={shadow}
              onChange={(value) => {
                setShadow(value)
                reset()
              }}
              disabled={running}
            />
            <ColourPicker
              label={t('duotone.highlight')}
              value={highlight}
              onChange={(value) => {
                setHighlight(value)
                reset()
              }}
              disabled={running}
            />
            <button
              type="button"
              className="btn-primary w-full aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              onClick={exportImage}
              aria-disabled={running}
            >
              {t('duotone.export')}
            </button>
          </div>
        </div>
      )}

      {running && <Progress value={progress?.value} message={t('duotone.exporting')} />}
      {error && <Note type="error">{t('duotone.exportError')}</Note>}
      {result && <DownloadButton result={result} label={t('duotone.download')} />}
    </div>
  )
}
