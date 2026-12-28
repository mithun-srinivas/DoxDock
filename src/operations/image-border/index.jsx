import { useEffect, useRef, useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { decode, dimsOf, IMAGE_FORMATS_HINT } from '../../lib/imageCanvas.js'
import { outName } from '../../lib/imageFormat.js'
import { drawImageBorder, renderImageBorder } from './helpers.js'

export default function ImageBorder() {
  const [file, setFile] = useState(null)
  const [bitmap, setBitmap] = useState(null)
  const [borderWidth, setBorderWidth] = useState(10)
  const [padding, setPadding] = useState(0)
  const [color, setColor] = useState('#000000')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const previewRef = useRef(null)

  useEffect(() => {
    return () => {
      if (bitmap && typeof bitmap.close === 'function') {
        bitmap.close()
      }
    }
  }, [bitmap])

  async function pick(files) {
    const selectedFile = files?.[0]
    if (!selectedFile) return

    setFile(selectedFile)
    setBitmap(null)
    setResult(null)
    setError('')

    try {
      const decoded = await decode(selectedFile)
      setBitmap(decoded)
    } catch (err) {
      setError(err.message || 'Could not load this image.')
    }
  }

  useEffect(() => {
    if (!bitmap || !previewRef.current) return

    try {
      const previewCanvas = previewRef.current
      const generatedCanvas = drawImageBorder(bitmap, {
        borderWidth,
        padding,
        color,
      })

      previewCanvas.width = generatedCanvas.width
      previewCanvas.height = generatedCanvas.height

      const context = previewCanvas.getContext('2d')
      if (!context) throw new Error('Could not display the preview.')

      context.drawImage(generatedCanvas, 0, 0)
    } catch (err) {
      setError(err.message || 'Could not create the preview.')
    }
  }, [bitmap, borderWidth, padding, color])

  async function exportImage() {
    if (!bitmap || !file) return

    try {
      setError('')
      const blob = await renderImageBorder(bitmap, {
        borderWidth,
        padding,
        color,
      })

      setResult({
        blob,
        filename: outName(file.name, 'png', '-bordered'),
      })
    } catch (err) {
      setError(err.message || 'Could not export the image.')
    }
  }

  const dimensions = bitmap ? dimsOf(bitmap) : null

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

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}

      {bitmap && (
        <>
          <div className="card space-y-5">
            <div>
              <h3 className="font-semibold text-gray-900 dark:text-white">Border settings</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Adjust the frame and see the changes in the preview.
              </p>
            </div>

            <div>
              <label htmlFor="border-color" className="field-label">
                Border colour
              </label>
              <input
                id="border-color"
                type="color"
                value={color}
                onChange={(event) => {
                  setColor(event.target.value)
                  setResult(null)
                  setError('')
                }}
                className="h-10 w-16 cursor-pointer"
              />
            </div>

            <div>
              <label htmlFor="border-width" className="field-label">
                Border width (px)
              </label>
              <input
                id="border-width"
                type="number"
                min="0"
                max="200"
                step="1"
                value={borderWidth}
                onChange={(event) => {
                  setBorderWidth(Number(event.target.value))
                  setResult(null)
                  setError('')
                }}
                className="field-input"
              />
            </div>

            <div>
              <label htmlFor="border-padding" className="field-label">
                Inner padding (px)
              </label>
              <input
                id="border-padding"
                type="number"
                min="0"
                max="200"
                step="1"
                value={padding}
                onChange={(event) => {
                  setPadding(Number(event.target.value))
                  setResult(null)
                  setError('')
                }}
                className="field-input"
              />
            </div>
          </div>

          <div className="card space-y-3">
            <h3 className="font-semibold text-gray-900 dark:text-white">Live preview</h3>

            <p className="text-sm text-gray-500 dark:text-gray-400">
              Original image: {dimensions.width} × {dimensions.height} px
            </p>

            <div className="overflow-auto rounded-lg bg-gray-100 p-3 dark:bg-gray-800">
              <canvas
                ref={previewRef}
                className="mx-auto h-auto max-w-full"
                aria-label="Preview of the image with its border"
              />
            </div>
          </div>

          <button type="button" onClick={exportImage} className="btn-primary">
            Export as PNG
          </button>

          {result && <DownloadButton result={result} label="Download bordered PNG" />}
        </>
      )}
    </div>
  )
}
