import { useMemo, useState } from 'react'
import Icon from '../../components/Icon.jsx'
import Note from '../../components/Note.jsx'
import { downloadBarcodePng, downloadBarcodeSvg, generateBarcodeSvg, validateEan13 } from './helpers.js'

const DEFAULT_VALUES = {
  code128: 'DoxDock-128',
  ean13: '590123412345',
}

export default function BarcodeGenerator() {
  const [type, setType] = useState('code128')
  const [code128Value, setCode128Value] = useState(DEFAULT_VALUES.code128)
  const [ean13Value, setEan13Value] = useState(DEFAULT_VALUES.ean13)
  const [downloadingPng, setDownloadingPng] = useState(false)
  const [downloadError, setDownloadError] = useState(null)

  const currentValue = type === 'code128' ? code128Value : ean13Value

  const { svg, error, resolvedValue } = useMemo(() => {
    const trimmed = currentValue.trim()

    if (!trimmed) {
      return { svg: '', error: null, resolvedValue: '' }
    }

    try {
      const normalized = type === 'ean13' ? validateEan13(trimmed) : currentValue
      const generated = generateBarcodeSvg(type, normalized)
      return { svg: generated, error: null, resolvedValue: normalized }
    } catch (err) {
      return {
        svg: '',
        error: err instanceof Error ? err.message : 'Unable to generate barcode.',
        resolvedValue: '',
      }
    }
  }, [type, currentValue])

  const handleTypeChange = (nextType) => {
    setType(nextType)
    setDownloadError(null)
  }

  const handleEan13Change = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, 13)
    setEan13Value(digitsOnly)
    setDownloadError(null)
  }

  const handleCode128Change = (event) => {
    setCode128Value(event.target.value)
    setDownloadError(null)
  }

  const safeFilename = (extension) => {
    const base = (resolvedValue || type).replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48)
    return `barcode-${type}-${base || 'output'}.${extension}`
  }

  const handleDownloadSvg = () => {
    if (!svg) return
    setDownloadError(null)
    try {
      downloadBarcodeSvg(svg, safeFilename('svg'))
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download SVG.')
    }
  }

  const handleDownloadPng = async () => {
    if (!svg || downloadingPng) return
    setDownloadError(null)
    setDownloadingPng(true)
    try {
      await downloadBarcodePng(svg, safeFilename('png'))
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download PNG.')
    } finally {
      setDownloadingPng(false)
    }
  }

  const isEan13AutoChecksum =
    type === 'ean13' && ean13Value.length === 12 && resolvedValue.length === 13 && !error

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="field-label">Barcode type</span>
          <select
            className="field-input"
            value={type}
            onChange={(event) => handleTypeChange(event.target.value)}
            aria-label="Barcode type"
          >
            <option value="code128">Code 128</option>
            <option value="ean13">EAN-13</option>
          </select>
        </label>

        {type === 'code128' ? (
          <label className="block">
            <span className="field-label">Code 128 text</span>
            <input
              type="text"
              className="field-input font-mono"
              value={code128Value}
              onChange={handleCode128Change}
              placeholder="Enter printable ASCII text"
              spellCheck="false"
              aria-invalid={Boolean(error)}
              aria-describedby="barcode-input-hint"
            />
          </label>
        ) : (
          <label className="block">
            <span className="field-label">EAN-13 digits</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{12,13}"
              maxLength={13}
              className="field-input font-mono"
              value={ean13Value}
              onChange={handleEan13Change}
              placeholder="12 or 13 digits"
              spellCheck="false"
              aria-invalid={Boolean(error)}
              aria-describedby="barcode-input-hint"
            />
          </label>
        )}
      </div>

      <p id="barcode-input-hint" className="text-sm text-slate-500 dark:text-slate-400">
        {type === 'code128'
          ? 'Supports printable ASCII characters (spaces, letters, numbers, and common symbols).'
          : 'Enter 12 digits to calculate and append the check digit automatically, or 13 digits to validate it.'}
      </p>

      {isEan13AutoChecksum && (
        <Note type="info" title="Check digit appended">
          Complete EAN-13 value: <span className="font-mono font-medium">{resolvedValue}</span>
        </Note>
      )}

      {error && (
        <Note type="error" title="Invalid barcode input">
          {error}
        </Note>
      )}

      <div className="card flex flex-col items-center gap-3 p-4">
        <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Live preview</span>
        <div className="flex min-h-40 w-full items-center justify-center overflow-x-auto rounded-lg bg-slate-100 p-4 dark:bg-slate-800">
          {svg ? (
            <div
              className="max-w-full rounded bg-white p-2 shadow-sm"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <span className="text-center text-sm text-slate-400">
              {error
                ? 'Fix the input above to render the barcode preview.'
                : 'Enter a value to render the barcode preview.'}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="btn-primary"
          onClick={handleDownloadSvg}
          disabled={!svg || downloadingPng}
        >
          <Icon name="download" className="h-4 w-4" />
          Download SVG
        </button>

        <button
          type="button"
          className="btn-secondary"
          onClick={handleDownloadPng}
          disabled={!svg || downloadingPng}
        >
          <Icon name="download" className="h-4 w-4" />
          {downloadingPng ? 'Exporting PNG…' : 'Download PNG'}
        </button>
      </div>

      {downloadError && (
        <Note type="error" title="Download failed">
          {downloadError}
        </Note>
      )}
    </div>
  )
}
