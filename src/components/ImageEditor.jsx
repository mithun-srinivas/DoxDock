import { useEffect, useState } from 'react'
import Dropzone from './Dropzone.jsx'
import FileList from './FileList.jsx'
import ToolFields, { JobStatus } from './ToolFields.jsx'
import ImageResult from './ImageResult.jsx'
import { useJob } from '../hooks/useJob.js'
import { decode, canvasToBlob, IMAGE_FORMATS_HINT } from '../lib/imageCanvas.js'
import { baseName } from '../lib/format.js'

async function openImages(files) {
  const images = []
  try {
    for (const file of files) images.push(await decode(file))
    return images
  } catch (error) {
    images.forEach((image) => image.close?.())
    throw error
  }
}

export default function ImageEditor({
  fields,
  defaults,
  render,
  suffix,
  multiple = false,
  generate = false,
}) {
  const [files, setFiles] = useState([])
  const [values, setValues] = useState(defaults)
  const input = useJob()
  const output = useJob()
  const { result: images } = input
  const { run, reset } = output
  function select(next) {
    setFiles(next)
    reset()
    if (next.length) input.run(() => openImages(next))
    else input.reset()
  }
  function move(from, to) {
    const next = [...files]
    next.splice(to, 0, ...next.splice(from, 1))
    select(next)
  }
  useEffect(() => () => images?.forEach((image) => image.close?.()), [images])
  useEffect(() => {
    if (!generate && !images) return
    const timer = setTimeout(
      () =>
        run(async () => {
          const canvas = render(multiple ? images : images?.[0], values)
          const blob = await canvasToBlob(canvas, 'png')
          const name = files.length === 1 ? baseName(files[0].name) + '-' : ''
          return { blob, width: canvas.width, height: canvas.height, filename: name + suffix + '.png' }
        }),
      160,
    )
    return () => {
      clearTimeout(timer)
      reset()
    }
  }, [values, images, files, generate, multiple, render, suffix, run, reset])
  return (
    <div className="space-y-4">
      {!generate && (
        <Dropzone
          accept="image/*"
          multiple={multiple}
          files={files}
          label={multiple ? 'Drop images here or click to add' : 'Drop an image here or click to browse'}
          hint={IMAGE_FORMATS_HINT}
          onFiles={(picked) => select(multiple ? [...files, ...picked] : picked)}
          className={files.length ? '!flex-row !p-2' : ''}
        />
      )}
      {multiple && (
        <FileList
          icon="image"
          files={files}
          onMove={move}
          onRemove={(i) => select(files.filter((_, j) => i !== j))}
          onClear={() => select([])}
        />
      )}
      <JobStatus job={input} />
      <div className="card p-4">
        <ToolFields fields={fields} values={values} onChange={setValues} />
      </div>
      <JobStatus job={output} />
      <ImageResult result={output.result} />
    </div>
  )
}
