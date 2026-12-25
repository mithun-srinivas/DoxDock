import { useRef, useState, useEffect } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import { JobStatus, CopyButton } from '../../components/ToolFields.jsx'
import { useJob } from '../../hooks/useJob.js'
import { decode } from '../../lib/imageCanvas.js'
import { checkSize } from '../../lib/raster.js'
import { colors, point } from './helpers.js'

export default function Eyedropper() {
  const job = useJob()
  const image = job.result
  const canvas = useRef(null)
  const loupe = useRef(null)
  const [picked, setPicked] = useState(null)
  const [saved, setSaved] = useState([])
  function sample(left, top) {
    const source = canvas.current
    const [x, y] = point(left, top, source.width, source.height)
    const pixel = source.getContext('2d').getImageData(x, y, 1, 1).data
    setPicked({ x, y, values: colors(pixel), alpha: pixel[3] })
    const ctx = loupe.current.getContext('2d')
    ctx.clearRect(0, 0, 99, 99)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(source, x - 5, y - 5, 11, 11, 0, 0, 99, 99)
    ctx.strokeStyle = 'white'
    ctx.strokeRect(44.5, 44.5, 10, 10)
    ctx.strokeStyle = 'black'
    ctx.strokeRect(45.5, 45.5, 8, 8)
  }
  useEffect(() => {
    if (!image) return
    canvas.current.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0)
    sample(image.width / 2, image.height / 2)
    return () => image.close?.()
  }, [image])
  function pick([file]) {
    setPicked(null)
    job.run(async () => {
      const bitmap = await decode(file)
      checkSize(bitmap.width, bitmap.height)
      return bitmap
    })
  }
  function key(event) {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!move || !picked) return
    event.preventDefault()
    sample(picked.x + move[0], picked.y + move[1])
  }
  return (
    <div className="space-y-4">
      <Dropzone
        accept="image/*"
        multiple={false}
        label="Choose an image"
        onFiles={pick}
        className={image ? '!flex-row !p-2' : ''}
      />
      <JobStatus job={job} />
      {image && (
        <div className="card space-y-3 p-4">
          <p className="text-sm">Click a pixel or focus the image and use the arrow keys.</p>
          <div className="relative mx-auto w-fit max-w-full">
            <canvas
              ref={canvas}
              width={image.width}
              height={image.height}
              tabIndex={0}
              aria-label="Pick a pixel with the arrow keys"
              className="block max-h-96 max-w-full cursor-crosshair"
              onKeyDown={key}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                sample(
                  ((e.clientX - rect.left) * image.width) / rect.width,
                  ((e.clientY - rect.top) * image.height) / rect.height,
                )
              }}
            />
            {picked && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-1 ring-black"
                style={{
                  left: ((picked.x + 0.5) * 100) / image.width + '%',
                  top: ((picked.y + 0.5) * 100) / image.height + '%',
                }}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <canvas
              ref={loupe}
              width={99}
              height={99}
              aria-label="Pixel magnifier"
              className="rounded-lg border"
            />
            {picked && (
              <div className="space-y-2">
                <p aria-live="polite" className="text-sm">
                  X {picked.x} · Y {picked.y} · {Math.round((picked.alpha / 255) * 100)}% opacity ·{' '}
                  {picked.values[0]}
                </p>
                <button
                  className="btn-primary"
                  onClick={() =>
                    setSaved([picked.values, ...saved.filter((v) => v[0] !== picked.values[0])].slice(0, 12))
                  }
                >
                  <span className="h-5 w-5 rounded border" style={{ backgroundColor: picked.values[0] }} />
                  Save swatch
                </button>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {picked?.values.map((value) => (
              <CopyButton key={value} value={value}>
                Copy {value}
              </CopyButton>
            ))}
          </div>
        </div>
      )}
      {saved.length > 0 && (
        <div className="card space-y-2 p-4">
          <h3 className="font-medium">Saved swatches · this session</h3>
          {saved.map(([hex, rgb, hsl]) => (
            <div key={hex} className="flex flex-wrap items-center gap-2">
              <span className="h-8 w-8 rounded border" style={{ backgroundColor: hex }} />
              <CopyButton value={hex}>{hex}</CopyButton>
              <span className="text-xs">
                {rgb} · {hsl}
              </span>
              <button
                className="btn-ghost"
                aria-label={'Remove ' + hex}
                onClick={() => setSaved(saved.filter((v) => v[0] !== hex))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
