import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import { useJob } from '../../hooks/useJob.js'
import { useLanguage } from '../../i18n/context.js'
import { formatBytes } from '../../lib/format.js'
import { readExifFromFile } from './helpers.js'

function MetadataSection({ title, entries, tagHeader, valueHeader, idHeader }) {
  if (!entries.length) return null

  return (
    <section className="card overflow-hidden" aria-label={title}>
      <div className="border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {title} <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">({entries.length})</span>
        </h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <th scope="col" className="px-4 py-2.5 font-medium">
                {tagHeader}
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {idHeader}
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {valueHeader}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {entries.map((entry, idx) => (
              <tr
                key={`${entry.ifd}-${entry.tagHex}-${idx}`}
                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <th
                  scope="row"
                  className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200"
                >
                  {entry.name}
                </th>
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                  {entry.tagHex}
                </td>
                <td className="break-all px-4 py-2.5 text-slate-700 dark:text-slate-300">
                  {entry.displayValue || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default function ExifViewer() {
  const { t } = useLanguage()
  const [file, setFile] = useState(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(null)
  const { running, progress, error, result, run } = useJob()

  const pick = (files) => {
    const chosen = files[0] || null
    setFile(chosen)
    setCopied(false)
    setCopyError(null)
    if (chosen) {
      run((p) => readExifFromFile(chosen, p))
    }
  }

  const copyCoordinates = async () => {
    if (!result?.gps) return
    const text = `${result.gps.latitude}, ${result.gps.longitude}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setCopyError(null)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
      setCopyError(t('exif-viewer.copyFailed'))
    }
  }

  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={pick}
        files={file ? [file] : []}
        accept=".jpg,.jpeg,image/jpeg"
        multiple={false}
        label={t('exif-viewer.pick')}
        hint={t('exif-viewer.formats')}
        icon="image"
      />

      {file && (
        <div className="card flex items-center gap-3 p-3">
          <Icon name="image" className="h-5 w-5 shrink-0 text-brand-600" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 dark:text-slate-100">
            {file.name}
          </span>
          <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
            {formatBytes(file.size)}
          </span>
        </div>
      )}

      {running && progress && <Progress value={progress.value} message={progress.message} />}

      {error && (
        <Note type="error" title={t('exif-viewer.error')}>
          {error}
        </Note>
      )}

      {result && !running && !result.hasExif && (
        <Note type="info" title={t('exif-viewer.emptyTitle')}>
          {t('exif-viewer.emptyBody')}
        </Note>
      )}

      {result && !running && result.hasExif && (
        <div className="space-y-6">
          {result.gps && (
            <section
              aria-label={t('exif-viewer.gpsFound')}
              className="rounded-xl border border-amber-300 bg-amber-50/90 p-4 dark:border-amber-700/70 dark:bg-amber-950/30"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                    <Icon name="alert" className="h-4 w-4 shrink-0" />
                    <span>{t('exif-viewer.gpsFound')}</span>
                  </div>
                  <p className="font-mono text-sm text-amber-950 dark:text-amber-100">
                    {t('exif-viewer.coordinates')}: {result.gps.latitude}, {result.gps.longitude}
                    {result.gps.altitude != null ? ` · ${t('exif-viewer.altitude')}: ${result.gps.altitude} m` : ''}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  <button
                    type="button"
                    className="btn-secondary shrink-0 text-xs"
                    onClick={copyCoordinates}
                  >
                    <Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" />
                    {copied ? t('exif-viewer.copied') : t('exif-viewer.copyCoordinates')}
                  </button>
                  <span
                    role="status"
                    aria-live="polite"
                    className={`text-xs ${
                      copyError ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {copyError ?? (copied ? t('exif-viewer.copied') : '')}
                  </span>
                </div>
              </div>
            </section>
          )}

          <div className="space-y-5">
            <MetadataSection
              title={t('exif-viewer.sectionGeneral')}
              entries={result.sections.general}
              tagHeader={t('exif-viewer.colTag')}
              idHeader={t('exif-viewer.colId')}
              valueHeader={t('exif-viewer.colValue')}
            />
            <MetadataSection
              title={t('exif-viewer.sectionCamera')}
              entries={result.sections.camera}
              tagHeader={t('exif-viewer.colTag')}
              idHeader={t('exif-viewer.colId')}
              valueHeader={t('exif-viewer.colValue')}
            />
            <MetadataSection
              title={t('exif-viewer.sectionGps')}
              entries={result.sections.gps}
              tagHeader={t('exif-viewer.colTag')}
              idHeader={t('exif-viewer.colId')}
              valueHeader={t('exif-viewer.colValue')}
            />
          </div>
        </div>
      )}
    </div>
  )
}
