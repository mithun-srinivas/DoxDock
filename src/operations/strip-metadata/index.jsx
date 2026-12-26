import { useLanguage } from '../../i18n/context.js'
import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import ImageResult from '../../components/ImageResult.jsx'
import { useJob } from '../../hooks/useJob.js'
import { formatBytes } from '../../lib/format.js'
import { stripMetadata } from './helpers.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
export default function StripMetadata() {
  const { t } = useLanguage()
  const [file, setFile] = useState(null)
  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()

  const pick = (files) => {
    setFile(files[0])
    reset()
  }
  const go = async () => {
    const output = await run((p) => stripMetadata(file, {}, p))

    if (output) {
      await trackFiles([file], 'strip-metadata')
    }
  }

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        accept="image/*"
        multiple={false}
        label={t('pick')}
        hint={t('exif')}
        icon="image"
      />

      {file && (
        <>
          <div className="card flex items-center gap-3 p-3">
            <Icon name="image" className="h-5 w-5 text-brand-600" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
            <span className="text-xs text-slate-400">{formatBytes(file.size)}</span>
          </div>
          <button type="button" className="btn-primary" onClick={go} disabled={running}>
            <Icon name="lock" className="h-4 w-4" />
            {t('strip-metadata.action')}
          </button>
        </>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title={t('strip-metadata.error')}>
          {error}
        </Note>
      )}
      {result && !running && (
        <>
          <Note type="info">{t('done')}</Note>
          <ImageResult result={result} />
        </>
      )}
    </div>
  )
}
