import { useState, useEffect } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Note from '../../components/Note.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { formatBytes } from '../../lib/format.js'
import { encodeImageToDataUri, decodeDataUriToBlob } from './helpers.js'

const ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg'

export default function ImageToBase64() {
  const [mode, setMode] = useState('encode')
  const [encoded, setEncoded] = useState(null)
  const [encodeError, setEncodeError] = useState('')
  const [copied, setCopied] = useState(false)

  const [uriInput, setUriInput] = useState('')
  const [decoded, setDecoded] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [decodeError, setDecodeError] = useState('')

  useEffect(() => {
    if (!decoded) {
      setPreviewUrl('')
      return undefined
    }
    const url = URL.createObjectURL(decoded.blob)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [decoded])

  const handleFiles = async (files) => {
    const file = files[0]
    if (!file) return
    setEncodeError('')
    setCopied(false)
    try {
      const res = await encodeImageToDataUri(file)
      setEncoded({ ...res, filename: file.name })
    } catch (err) {
      setEncoded(null)
      setEncodeError(err.message || 'Failed to encode image.')
    }
  }

  const handleCopy = async () => {
    if (!encoded?.dataUri) return
    try {
      await navigator.clipboard.writeText(encoded.dataUri)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setEncodeError('Could not copy automatically. Select the text and press Ctrl/Cmd+C.')
    }
  }

  const handleDecode = (e) => {
    e.preventDefault()
    setDecodeError('')
    try {
      const res = decodeDataUriToBlob(uriInput)
      setDecoded(res)
    } catch (err) {
      setDecoded(null)
      setDecodeError(err.message || 'Invalid Data URI.')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2" role="group" aria-label="Conversion direction">
        <button
          type="button"
          onClick={() => setMode('encode')}
          aria-pressed={mode === 'encode'}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition focus:outline-none focus:ring-2 focus:ring-brand-500 ${
            mode === 'encode'
              ? 'bg-brand-600 text-white border-brand-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-brand-500'
          }`}
        >
          Image → Base64
        </button>
        <button
          type="button"
          onClick={() => setMode('decode')}
          aria-pressed={mode === 'decode'}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition focus:outline-none focus:ring-2 focus:ring-brand-500 ${
            mode === 'decode'
              ? 'bg-brand-600 text-white border-brand-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-brand-500'
          }`}
        >
          Base64 → Image
        </button>
      </div>

      {mode === 'encode' ? (
        <div className="space-y-4">
          <Dropzone
            onFiles={handleFiles}
            accept={ACCEPT}
            multiple={false}
            label={encoded?.filename}
          />

          {encodeError && (
            <Note type="error" title="Could not encode image">
              {encodeError}
            </Note>
          )}

          {encoded && (
            <div className="card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-slate-600 dark:text-slate-300">
                  Original: <strong>{formatBytes(encoded.bytes)}</strong> · Data URI:{' '}
                  <strong>{formatBytes(encoded.encodedBytes)}</strong>
                </div>
                <button type="button" onClick={handleCopy} className="btn-primary">
                  {copied ? 'Copied!' : 'Copy Data URI'}
                </button>
              </div>
              <div>
                <label htmlFor="encoded-data-uri" className="field-label">
                  Base64 Data URI
                </label>
                <textarea
                  id="encoded-data-uri"
                  readOnly
                  rows={6}
                  value={encoded.dataUri}
                  className="field-input w-full font-mono text-xs"
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleDecode} className="space-y-4">
          <div className="card p-5 space-y-4">
            <div>
              <label htmlFor="decode-data-uri-input" className="field-label">
                Paste Data URI
              </label>
              <textarea
                id="decode-data-uri-input"
                rows={6}
                placeholder="data:image/png;base64,iVBORw0KGgo..."
                value={uriInput}
                onChange={(e) => {
                  setUriInput(e.target.value)
                  setDecodeError('')
                }}
                className="field-input w-full font-mono text-xs"
              />
            </div>
            <button type="submit" className="btn-primary" disabled={!uriInput.trim()}>
              Decode image
            </button>
          </div>

          {decodeError && (
            <Note type="error" title="Invalid Data URI">
              {decodeError}
            </Note>
          )}

          {decoded && (
            <div className="card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-slate-600 dark:text-slate-300">
                  Type: <strong>{decoded.mime}</strong> · Size:{' '}
                  <strong>{formatBytes(decoded.bytes)}</strong>
                </div>
                <DownloadButton result={{ blob: decoded.blob, filename: decoded.filename }} />
              </div>
              {previewUrl && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 bg-slate-50 dark:bg-slate-900/50">
                  <img
                    src={previewUrl}
                    alt="Decoded preview"
                    className="max-h-72 mx-auto object-contain"
                  />
                </div>
              )}
            </div>
          )}
        </form>
      )}
    </div>
  )
}
