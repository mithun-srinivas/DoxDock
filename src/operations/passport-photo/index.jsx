import { useEffect, useRef, useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import { useJob } from '../../hooks/useJob.js'
import { decode, IMAGE_FORMATS_HINT } from '../../lib/imageCanvas.js'
import { downloadBlob } from '../../lib/download.js'
import { presets, photoSize, sheetLayout, printSheet, encodePhoto } from './helpers.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'

export default function PassportPhoto() {
  const { run, result, error, running } = useJob()

  const pick = ([file]) => run(async () => ({ file, image: await decode(file) }))
  useEffect(() => () => result?.image.close?.(), [result])
  return (
    <div className="space-y-4">
      <Dropzone
        onFiles={pick}
        multiple={false}
        accept="image/jpeg,image/png,image/webp,image/avif"
        label={result ? 'Choose another portrait' : 'Drop a portrait here or click to browse'}
        className={result ? '!flex-row !p-2' : ''}
        hint={result ? undefined : IMAGE_FORMATS_HINT}
      />
      {running && <Progress message="Opening portrait…" />}
      {error && <Note type="error">{error}</Note>}
      {result && <Editor {...result} />}
    </div>
  )
}

function Editor({ file, image }) {
  const [preset, setPreset] = useState('india')
  const [dpi, setDpi] = useState(300)
  const [width, setWidth] = useState('35')
  const [height, setHeight] = useState('45')
  const [background, setBackground] = useState('')
  const [guide, setGuide] = useState(true)
  const [zoom, setZoom] = useState(100)
  const [x, setX] = useState(0)
  const [y, setY] = useState(0)
  const [copies, setCopies] = useState('')
  const mask = useJob()
  const output = useJob()
  const canvas = useRef(null)
  const size = photoSize(preset, dpi, width, height)
  const capacity = size ? sheetLayout(size, dpi).capacity : 0
  const count = copies === '' ? capacity : Number(copies)
  const source = background ? mask.result : image
  const busy = mask.running || output.running
  const { trackFiles } = useRecentFiles()

  useEffect(() => () => mask.result?.close?.(), [mask.result])

  function changeBackground(color) {
    setBackground(color)
    if (color && !mask.result)
      mask.run(async (progress) => {
        const { removeBackground } = await import('../remove-background/helper.js')
        const { blob } = await removeBackground(file, progress)
        return decode(blob)
      })
  }

  useEffect(() => {
    const photo = canvas.current
    if (!photo || !source) return
    const { width: w, height: h } = photo
    const ctx = photo.getContext('2d')
    ctx.fillStyle = background || 'white'
    ctx.fillRect(0, 0, w, h)
    const scale = (Math.max(w / source.width, h / source.height) * zoom) / 100
    const dw = source.width * scale
    const dh = source.height * scale
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, (w - dw) / 2 + (x * dw) / 100, (h - dh) / 2 + (y * dh) / 100, dw, dh)
  }, [source, background, size?.width, size?.height, x, y, zoom])

  async function save(sheet) {
    const saved = await output.run(async () => {
      const target = sheet ? printSheet(canvas.current, dpi, count) : canvas.current
      const blob = await encodePhoto(target, dpi)

      downloadBlob(blob, sheet ? 'passport-4x6.jpg' : 'passport-photo.jpg')

      return true
    })

    if (saved) {
      await trackFiles([file], 'passport-photo')
    }
  }
  return (
    <div className="space-y-4">
      <div className="card grid items-center gap-6 p-5 md:grid-cols-2">
        <div className="min-w-0 space-y-3 text-center">
          {size ? (
            <>
              <div
                className="relative mx-auto overflow-hidden rounded-lg shadow"
                style={{ width: Math.min(340, (360 * size.width) / size.height), maxWidth: '100%' }}
              >
                <canvas
                  ref={canvas}
                  width={size.width}
                  height={size.height}
                  className="block w-full"
                  aria-label="ID photo preview"
                />
                {guide && (
                  <svg
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full drop-shadow"
                    fill="none"
                    stroke="white"
                    strokeWidth="1.5"
                    strokeDasharray="6 4"
                  >
                    <ellipse cx="50%" cy="42%" rx="24%" ry="32%" />
                    <line x1="15%" y1="40%" x2="85%" y2="40%" />
                    <line x1="50%" y1="4%" x2="50%" y2="88%" />
                  </svg>
                )}
              </div>
              <p className="text-sm font-medium">
                {size.width} × {size.height} px · {dpi} DPI · JPEG
              </p>
              <label className="text-sm">
                <input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} /> Face
                guide (preview only)
              </label>
            </>
          ) : (
            <Note type="warning">Choose a size that gives 1–4096 whole pixels per side.</Note>
          )}
        </div>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <label className="field-label">
            Photo size
            <select
              className="field-input"
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value)
                setCopies('')
              }}
            >
              {Object.entries(presets).map(([key, [label]]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {(preset === 'mm' || preset === 'px') && (
            <div className="grid grid-cols-2 gap-3">
              {[
                ['Width', width, setWidth],
                ['Height', height, setHeight],
              ].map(([label, value, set]) => (
                <label key={label} className="field-label">
                  {label} ({preset})
                  <input
                    className="field-input"
                    type="number"
                    step={preset === 'mm' ? 'any' : 1}
                    value={value}
                    onChange={(e) => {
                      set(e.target.value)
                      setCopies('')
                    }}
                  />
                </label>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="field-label">
              Resolution
              <select
                className="field-input"
                value={dpi}
                onChange={(e) => {
                  setDpi(Number(e.target.value))
                  setCopies('')
                }}
              >
                <option value="300">300 DPI</option>
                <option value="600">600 DPI</option>
              </select>
            </label>
            <label className="field-label">
              Background
              <select
                className="field-input"
                value={background}
                onChange={(e) => changeBackground(e.target.value)}
              >
                <option value="">Original</option>
                <option value="#ffffff">White</option>
                <option value="#add8e6">Light blue</option>
              </select>
            </label>
          </div>
          {[
            ['Zoom', zoom, setZoom, 50, 300],
            ['Horizontal', x, setX, -50, 50],
            ['Vertical', y, setY, -50, 50],
          ].map(([label, value, set, min, max]) => (
            <label key={label} className="block text-sm">
              {label} <span className="float-right tabular-nums">{value}%</span>
              <input
                className="block w-full accent-brand-600"
                type="range"
                min={min}
                max={max}
                value={value}
                onChange={(e) => set(Number(e.target.value))}
              />
            </label>
          ))}
          <button
            className="btn-ghost"
            onClick={() => {
              setZoom(100)
              setX(0)
              setY(0)
            }}
          >
            Reset framing
          </button>
        </fieldset>
      </div>
      {mask.progress && <Progress {...mask.progress} />}
      {background && mask.error && (
        <Note type="error">{mask.error} Select Original to continue without replacement.</Note>
      )}
      {output.error && <Note type="error">{output.error}</Note>}
      {size && (
        <fieldset disabled={busy || !source} className="card flex flex-wrap items-end gap-4 p-4">
          <button className="btn-primary" onClick={() => save(false)}>
            Download photo
          </button>
          {capacity ? (
            <>
              <label className="field-label">
                Copies
                <select className="field-input" value={count} onChange={(e) => setCopies(e.target.value)}>
                  {Array.from({ length: capacity }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </select>
              </label>
              <button className="btn-secondary" onClick={() => save(true)}>
                Download 4 × 6 in sheet
              </button>
              <p className="w-full text-xs">
                Print at actual size (100%). Use borderless printing for edge-to-edge layouts.
              </p>
            </>
          ) : (
            <p className="text-sm">This photo is too large for a 4 × 6 inch sheet.</p>
          )}
        </fieldset>
      )}
    </div>
  )
}
