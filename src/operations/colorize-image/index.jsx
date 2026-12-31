import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import ResultGallery from '../../components/ResultGallery.jsx'
import Icon from '../../components/Icon.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
import { formatBytes } from '../../lib/format.js'
import { colorizeImages } from './helpers.js'

export default function ColorizeImage() {
  const [files, setFiles] = useState([])
  const { running, slow, progress, error, result, run, reset, cancel } = useJob()
  const { trackFiles } = useRecentFiles()

  const pick = (next) => {
    setFiles(next)
    reset()
  }

  const go = async () => {
    const output = await run((p) => colorizeImages(files, p))
    if (output) {
      await trackFiles(files, 'colorize-image')
    }
  }

  const total = files.reduce((sum, f) => sum + f.size, 0)

  return (
    <div className="space-y-6">
      <Dropzone onFiles={pick} accept="image/*" multiple label="Drop images here or click to browse" icon="image" />

      {files.length > 0 && (
        <>
          <div className="card flex flex-wrap items-center gap-3 p-3">
            <Icon name="image" className="h-5 w-5 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {files.length} file{files.length === 1 ? '' : 's'} · {formatBytes(total)}
            </span>
          </div>

          <div className="flex gap-3">
            <button type="button" className="btn-primary" onClick={go} disabled={running}>
              <Icon name="sparkles" className="h-4 w-4" />
              Colorize {files.length > 1 ? 'Images' : 'Image'}
            </button>
            {slow && (
              <button type="button" className="btn-ghost" onClick={cancel}>
                Cancel
              </button>
            )}
          </div>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && <Note type="error" title="Processing failed">{error}</Note>}

      {result && !running && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {result.map((item) => (
              <div key={item.name} className="card space-y-3 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-neutral-500">Before</span>
                    <img src={item.originalUrl} alt={`Original ${item.name}`} className="w-full rounded object-cover" />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-brand-600">After</span>
                    <img src={item.url} alt={`Colorized ${item.name}`} className="w-full rounded object-cover" />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <ResultGallery results={result} zipName="doxdock-colorized.zip" />
        </div>
      )}
    </div>
  )
}
