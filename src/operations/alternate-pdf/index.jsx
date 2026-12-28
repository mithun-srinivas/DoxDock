import { useState, useRef, useCallback, useEffect } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import FileList from '../../components/FileList.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { dedupeFiles, skippedNotice } from '../../lib/dedupeFiles.js'
import { alternatePdfs } from './helpers.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
const isPdf = (file) => /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)

export default function AlternatePdf() {
  const [files, setFiles] = useState([])
  const [notice, setNotice] = useState('')
  const [addError, setAddError] = useState('')
  const [reverseSecond, setReverseSecond] = useState(false)
  const { running, progress, error, result, run, reset } = useJob()
  const { trackFiles } = useRecentFiles()

  const filesRef = useRef(files)
  useEffect(() => {
    filesRef.current = files
  }, [files])

  const revisionRef = useRef(0)
  const queueRef = useRef(Promise.resolve())

  const add = useCallback(
    (incoming) => {
      const pdfs = (incoming || []).filter(isPdf)
      if (pdfs.length === 0) return

      queueRef.current = queueRef.current.then(async () => {
        // Bounded retry loop so a rapidly changing file list cannot spin forever.
        const MAX_ATTEMPTS = 10
        let attempts = 0
        let result

        while (attempts < MAX_ATTEMPTS) {
          attempts += 1
          // Snapshot the revision immediately before each dedupe attempt so we
          // can detect whether the list changed while hashing was in flight.
          const startRevision = revisionRef.current
          const currentFiles = [...filesRef.current]
          try {
            result = await dedupeFiles(currentFiles, pdfs)
          } catch (err) {
            // If the list changed during the failed attempt, retry against the
            // latest list; otherwise surface the hashing error to the user.
            if (revisionRef.current !== startRevision) continue
            setAddError(err?.message || 'Could not check the selected PDFs for duplicates.')
            return
          }
          // Revision unchanged during hashing -> safe to apply this result.
          if (revisionRef.current === startRevision) break
          // Otherwise retry from the latest file list.
        }

        if (attempts >= MAX_ATTEMPTS) {
          setAddError(
            'Could not add the selected PDFs because the file list kept changing. Please try again.',
          )
          return
        }

        const { unique, skipped } = result
        setAddError('')
        setNotice(skipped > 0 ? skippedNotice(skipped) : '')
        if (unique.length === 0) return
        const next = [...filesRef.current, ...unique]
        filesRef.current = next
        revisionRef.current += 1
        setFiles(next)
        reset()
      })
    },
    [reset],
  )

  const move = (from, to) => {
    revisionRef.current += 1
    setFiles((prev) => {
      const next = [...prev]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item)
      filesRef.current = next
      return next
    })
    reset()
  }

  const clear = () => {
    revisionRef.current += 1
    setFiles([])
    filesRef.current = []
    setNotice('')
    setAddError('')
    reset()
  }

  const removeAt = (i) => {
    revisionRef.current += 1
    setFiles((prev) => {
      const next = prev.filter((_, idx) => idx !== i)
      filesRef.current = next
      return next
    })
    reset()
  }

  const interleave = async () => {
    const output = await run((onProgress) =>
      alternatePdfs(files, { reverseSecond }, onProgress).then((blob) => ({
        blob,
        filename: 'alternated.pdf',
      })),
    )

    if (output) {
      await trackFiles(files, 'alternate-pdf')
    }
  }
  return (
    <div className="space-y-6">
      <Dropzone
        onFiles={add}
        files={files}
        accept="application/pdf,.pdf"
        label="Drop PDFs here or click to browse"
        hint="Add two or more PDFs, then drag to set the order"
      />

      {files.length > 0 && (
        <>
          <FileList files={files} onMove={move} onRemove={removeAt} onClear={clear} />

          {files.length >= 2 && (
            <div className="card p-4">
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={reverseSecond}
                  onChange={(event) => {
                    setReverseSecond(event.target.checked)
                    reset()
                  }}
                  className="mt-1 accent-brand-600"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">Reverse the second file</span>
                  <span className="block text-xs text-slate-400">For backs scanned last-page-first.</span>
                </span>
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              onClick={interleave}
              disabled={running || files.length < 2}
            >
              <Icon name="shuffle" className="h-4 w-4" />
              Alternate {files.length > 1 ? `${files.length} PDFs` : 'PDFs'}
            </button>
            {result && <DownloadButton result={result} />}
          </div>
        </>
      )}

      {notice && <Note type="warning">{notice}</Note>}
      {addError && (
        <Note type="error" title="Could not add PDFs">
          {addError}
        </Note>
      )}
      {running && progress && <Progress value={progress.value} message={progress.message} />}
      {error && (
        <Note type="error" title="Alternate failed">
          {error}
        </Note>
      )}
    </div>
  )
}
