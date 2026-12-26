import { useCallback, useEffect, useRef, useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Icon from '../../components/Icon.jsx'
import Note from '../../components/Note.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { decode, dimsOf, IMAGE_FORMATS_HINT } from '../../lib/imageCanvas.js'
import AnnotatorCanvas from './AnnotatorCanvas.jsx'
import { renderAnnotatedImage } from './helpers.js'

const TOOLS = [
  { id: 'select', label: 'Select' },
  { id: 'pen', label: 'Pen', icon: 'pen' },
  { id: 'rectangle', label: 'Rectangle', icon: 'square' },
  { id: 'arrow', label: 'Arrow', icon: 'arrowUp' },
  { id: 'text', label: 'Text', icon: 'type' },
  { id: 'highlighter', label: 'Highlighter', icon: 'highlighter' },
]

export default function ImageAnnotator() {
  const [file, setFile] = useState(null)
  const [loaded, setLoaded] = useState(null)
  const [annotations, setAnnotations] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const historyRef = useRef({ past: [], future: [] })
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false })
  const [tool, setTool] = useState('pen')
  const [color, setColor] = useState('#e53935')
  const [strokeWidth, setStrokeWidth] = useState(4)
  const [fontSize, setFontSize] = useState(24)
  const [text, setText] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    if (!file) return

    let cancelled = false
    let decoded = null
    let previewUrl = null

    decode(file)
      .then((image) => {
        if (cancelled) {
          image.close?.()
          return
        }

        decoded = image
        previewUrl = URL.createObjectURL(file)

        setLoaded({
          file,
          bitmap: image,
          natural: dimsOf(image),
          imageUrl: previewUrl,
        })
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause.message || 'Could not open this image.')
        }
      })

    return () => {
      cancelled = true
      decoded?.close?.()
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [file])

  const pick = (files) => {
    if (!files.length) return

    setLoaded(null)
    setFile(files[0])
    setAnnotations([])
    setSelectedId(null)
    historyRef.current = { past: [], future: [] }
    setHistoryState({ canUndo: false, canRedo: false })
    setResult(null)
    setError('')
  }

  const updateAnnotations = useCallback(
    (next) => {
      if (next === annotations) return

      const past = [...historyRef.current.past, annotations].slice(-100)
      historyRef.current = { past, future: [] }

      setAnnotations(next)
      setHistoryState({ canUndo: past.length > 0, canRedo: false })
      setResult(null)
    },
    [annotations],
  )

  const undo = useCallback(() => {
    const previous = historyRef.current.past.pop()
    if (!previous) return

    const future = [...historyRef.current.future, annotations]
    historyRef.current.future = future
    setAnnotations(previous)
    setSelectedId(null)
    setHistoryState({
      canUndo: historyRef.current.past.length > 0,
      canRedo: future.length > 0,
    })
    setResult(null)
  }, [annotations])

  const redo = useCallback(() => {
    const next = historyRef.current.future.pop()
    if (!next) return

    const past = [...historyRef.current.past, annotations].slice(-100)
    historyRef.current.past = past
    setAnnotations(next)
    setSelectedId(null)
    setHistoryState({
      canUndo: past.length > 0,
      canRedo: historyRef.current.future.length > 0,
    })
    setResult(null)
  }, [annotations])

  const exportImage = async () => {
    if (!loaded || loaded.file !== file || exporting) return

    setExporting(true)
    setError('')

    try {
      const blob = await renderAnnotatedImage(loaded.bitmap, annotations)
      const baseName = (file?.name || 'image').replace(/\.[^.]+$/, '') || 'image'

      setResult({
        blob,
        filename: `${baseName}-annotated.png`,
      })
    } catch (cause) {
      setError(cause.message || 'Could not export the annotated image.')
    } finally {
      setExporting(false)
    }
  }

  const ready = loaded?.file === file ? loaded : null

  useEffect(() => {
    if (!ready) return

    const handleKeyDown = (event) => {
      const target = event.target
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) {
        return
      }

      const key = event.key.toLowerCase()
      if (key === 'delete' || key === 'backspace') {
        if (selectedId === null) return

        event.preventDefault()
        updateAnnotations(annotations.filter((item) => item.id !== selectedId))
        setSelectedId(null)
        return
      }

      if (!(event.ctrlKey || event.metaKey) || event.altKey) return

      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (key === 'y' && !event.shiftKey) {
        event.preventDefault()
        redo()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [ready, redo, undo, selectedId, annotations, updateAnnotations])

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="image/*"
        multiple={false}
        label="Drop an image here or click to browse"
        hint={`${IMAGE_FORMATS_HINT} — annotate screenshots and images privately, right in your browser`}
      />

      {file && !ready && !error && (
        <p className="text-sm text-slate-500 dark:text-slate-400" role="status">
          Loading image…
        </p>
      )}

      {ready && (
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="field-label">Annotation tools</span>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select a tool, then draw or click on the image.
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {ready.natural.width} × {ready.natural.height}px
            </span>
          </div>

          <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Annotation tools">
            {TOOLS.map(({ id, label, icon }) => (
              <button
                key={id}
                type="button"
                className={tool === id ? 'btn-primary' : 'btn-secondary'}
                aria-label={label}
                aria-pressed={tool === id}
                title={label}
                onClick={() => setTool(id)}
              >
                {icon && <Icon name={icon} className="h-4 w-4" />}
                {label}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="field-label" htmlFor="annotator-color">
                Annotation colour
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="annotator-color"
                  type="color"
                  value={color}
                  onChange={(event) => setColor(event.target.value)}
                  className="h-10 w-14 cursor-pointer rounded border border-slate-300 bg-transparent dark:border-slate-700"
                />
                <span className="text-sm text-slate-600 dark:text-slate-300">{color}</span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="field-label" htmlFor="annotator-width">
                Stroke width: {strokeWidth}px
              </label>
              <input
                id="annotator-width"
                type="range"
                min="1"
                max="20"
                value={strokeWidth}
                onChange={(event) => setStrokeWidth(Number(event.target.value))}
                className="w-full accent-brand-600"
              />
            </div>
          </div>

          {tool === 'text' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="field-label" htmlFor="annotator-text">
                  Text label
                </label>
                <input
                  id="annotator-text"
                  type="text"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="Enter text, then click the image"
                  maxLength={500}
                  className="field-input"
                />
              </div>
              <div className="space-y-2">
                <label className="field-label" htmlFor="annotator-font-size">
                  Font size: {fontSize}px
                </label>
                <input
                  id="annotator-font-size"
                  type="range"
                  min="12"
                  max="72"
                  value={fontSize}
                  onChange={(event) => setFontSize(Number(event.target.value))}
                  className="w-full accent-brand-600"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-xs text-slate-500 dark:text-slate-400">
              {annotations.length} annotation(s)
              {selectedId !== null && ' · 1 selected'}
            </span>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                updateAnnotations(annotations.filter((item) => item.id !== selectedId))
                setSelectedId(null)
              }}
              disabled={selectedId === null}
              aria-label="Delete selected annotation"
              title="Delete selected annotation (Delete)"
            >
              <Icon name="trash" className="h-4 w-4" />
              Delete
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={undo}
              disabled={!historyState.canUndo}
              aria-label="Undo last annotation"
              title="Undo (Ctrl/⌘ + Z)"
            >
              <Icon name="undo" className="h-4 w-4" />
              Undo
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={redo}
              disabled={!historyState.canRedo}
              aria-label="Redo last annotation"
              title="Redo (Ctrl/⌘ + Shift + Z)"
            >
              Redo
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                updateAnnotations([])
                setSelectedId(null)
              }}
              disabled={annotations.length === 0}
            >
              <Icon name="trash" className="h-4 w-4" />
              Clear all
            </button>
          </div>

          <div className="overflow-x-auto">
            <AnnotatorCanvas
              imageUrl={ready.imageUrl}
              natural={ready.natural}
              annotations={annotations}
              onChange={updateAnnotations}
              selectedId={selectedId}
              onSelect={setSelectedId}
              tool={tool}
              color={color}
              strokeWidth={strokeWidth}
              fontSize={fontSize}
              text={text}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary" onClick={exportImage} disabled={exporting}>
              <Icon name="download" className="h-4 w-4" />
              {exporting ? 'Exporting…' : 'Export PNG'}
            </button>
            {result && <DownloadButton result={result} label="Download annotated PNG" />}
          </div>
        </div>
      )}

      {error && (
        <Note type="error" title="Image annotator">
          {error}
        </Note>
      )}

      <Note type="info">
        Your image and annotations stay in this browser. Export creates a flattened PNG at the original image
        resolution. Nothing is uploaded.
      </Note>
    </div>
  )
}
