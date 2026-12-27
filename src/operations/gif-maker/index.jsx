import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import FileList from '../../components/FileList.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import ImageResult from '../../components/ImageResult.jsx'
import Icon from '../../components/Icon.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
import { createGif } from './helpers.js'
import { useOperationSettings } from '../../hooks/useOperationSettings.js'
import OperationSettingsReset from '../../components/OperationSettingsReset.jsx'

const MAX_IMAGES = 20
const DEFAULT_SETTINGS = { delay: 100, looped: true }
const SETTING_VALIDATORS = {
  delay: (value) => Number.isInteger(Number(value)) && Number(value) >= 50 && Number(value) <= 2000,
  looped: (value) => typeof value === 'boolean',
}

export default function GifMaker() {
  const [files, setFiles] = useState([])
  const [notice, setNotice] = useState('')
  const [settings, updateSettings, resetSettings] = useOperationSettings('gif-maker', DEFAULT_SETTINGS, SETTING_VALIDATORS)
  const { delay, looped } = settings
  const setDelay = (delay) => updateSettings({ delay })
  const setLooped = (looped) => updateSettings({ looped })

  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()

  const addFiles = (incoming) => {
    const images = incoming.filter((file) => file.type.startsWith('image/'))
    const rejected = incoming.length - images.length
    const next = [...files]
    let duplicates = 0
    let limited = 0

    images.forEach((file) => {
      const duplicate = next.some(
        (existing) =>
          existing.name === file.name &&
          existing.size === file.size &&
          existing.lastModified === file.lastModified,
      )

      if (duplicate) {
        duplicates += 1
        return
      }

      if (next.length >= MAX_IMAGES) {
        limited += 1
        return
      }

      next.push(file)
    })

    setFiles(next)
    reset()

    const messages = []

    if (rejected) messages.push(`${rejected} non-image file(s) were skipped.`)
    if (duplicates) messages.push(`${duplicates} duplicate image(s) were skipped.`)
    if (limited) messages.push(`You can use up to ${MAX_IMAGES} images.`)

    setNotice(messages.join(' '))
  }

  const move = (from, to) => {
    setFiles((previous) => {
      const next = [...previous]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item)
      return next
    })
    reset()
  }

  const remove = (index) => {
    setFiles((previous) => previous.filter((_, i) => i !== index))
    reset()
  }

  const clearFiles = () => {
    setFiles([])
    setNotice('')
    reset()
  }

  const generate = async () => {
    if (files.length < 2) return

    const output = await run((onProgress) =>
      createGif(files, { delay, looped }, onProgress),
    )

    if (output) {
      await trackFiles(files, 'gif-maker')
    }
  }

  return (
    <div className="space-y-6">
      {!running && (
        <Dropzone
          onFiles={addFiles}
          files={files}
          accept="image/*"
          multiple
          label="Drop images here or click to browse"
          hint="Add 2–20 images. Their order determines the GIF animation sequence."
          icon="imagePlus"
        />
      )}

      {files.length > 0 && (
        <>
          <FileList
            files={files}
            onMove={running ? undefined : move}
            onRemove={running ? undefined : remove}
            onClear={running ? undefined : clearFiles}
            icon="image"
          />

          <div className="card space-y-5 p-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Animation settings</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Customize the playback speed and looping behavior.
              </p>
            </div>

            <label className="block space-y-2">
              <span className="flex items-center justify-between gap-3">
                <span className="field-label">Frame delay</span>
                <span className="text-sm font-semibold text-brand-600">{delay} ms</span>
              </span>
              <input
                type="range"
                min="50"
                max="2000"
                step="10"
                value={delay}
                disabled={running}
                onChange={(event) => {
                  setDelay(Number(event.target.value))
                  reset()
                }}
                className="w-full accent-brand-600"
              />
              <span className="flex justify-between text-xs text-slate-400">
                <span>Faster · 50 ms</span>
                <span>Slower · 2000 ms</span>
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={looped}
                disabled={running}
                onChange={(event) => {
                  setLooped(event.target.checked)
                  reset()
                }}
                className="accent-brand-600"
              />
              <span>
                <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                  Loop continuously
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {looped ? 'The animation repeats indefinitely.' : 'The animation plays once and stops.'}
                </span>
              </span>
            </label>

            <Note type="info">
              Images are fitted to a common canvas, with the longest side limited to 800 pixels. Transparent
              areas use a white background.
            </Note>
            <OperationSettingsReset onReset={resetSettings} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              onClick={generate}
              disabled={running || files.length < 2}
            >
              <Icon name="imagePlus" className="h-4 w-4" />
              {running ? 'Creating GIF…' : 'Create GIF'}
            </button>
          </div>
        </>
      )}

      {notice && <Note type="warning">{notice}</Note>}

      {running && progress && <Progress value={progress.value} message={progress.message} />}

      {error && (
        <Note type="error" title="Couldn’t create the GIF">
          {error}
        </Note>
      )}

      {result && !running && (
        <>
          <Note type="info">Your animated GIF is ready. It was generated entirely on this device.</Note>
          <ImageResult result={result} />
        </>
      )}
    </div>
  )
}
