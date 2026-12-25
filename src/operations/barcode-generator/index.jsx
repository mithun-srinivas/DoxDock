import { useRef, useState } from 'react'
import ToolFields, { JobStatus } from '../../components/ToolFields.jsx'
import { useJob } from '../../hooks/useJob.js'
import { canvasToBlob } from '../../lib/imageCanvas.js'
import DownloadButton from '../../components/DownloadButton.jsx'
import { draw } from './helpers.js'
export default function Barcode() {
  const svg = useRef(null)
  const job = useJob()
  const [values, set] = useState({ format: 'CODE128', value: '' })
  function generate() {
    job.run(async () => {
      const { value, format } = values
      draw(svg.current, value, format)
      const xml = new XMLSerializer().serializeToString(svg.current)
      const canvas = document.createElement('canvas')
      draw(canvas, value, format)
      return {
        svg: { blob: new Blob([xml], { type: 'image/svg+xml' }), filename: 'barcode.svg' },
        png: { blob: await canvasToBlob(canvas, 'png'), filename: 'barcode.png' },
      }
    })
  }
  return (
    <div className="space-y-4">
      <ToolFields
        fields={{
          format: { label: 'Barcode format', choices: { CODE128: 'Code 128', EAN13: 'EAN-13' } },
          value: { label: values.format === 'EAN13' ? '12 or 13 digits' : 'Barcode text', type: 'text' },
        }}
        values={values}
        onChange={(v) => {
          set(v)
          job.reset()
        }}
      />
      <button className="btn-primary" onClick={generate} disabled={job.running}>
        Generate barcode
      </button>
      <JobStatus job={job} />
      <div
        hidden={!job.result}
        className="rounded-xl bg-white [&>svg]:mx-auto [&>svg]:h-auto [&>svg]:max-w-full"
      >
        <svg ref={svg} role="img" aria-label="Barcode preview" />
      </div>
      {job.result && (
        <div className="flex flex-wrap gap-3">
          <DownloadButton result={job.result.svg} label="Download SVG" />
          <DownloadButton result={job.result.png} label="Download PNG" />
        </div>
      )}
    </div>
  )
}
