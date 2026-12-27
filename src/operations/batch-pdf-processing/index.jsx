
import { useState } from 'react'
import Dropzone from '../../components/Dropzone.jsx'
import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'
import { useJob } from '../../hooks/useJob.js'
import { formatBytes } from '../../lib/format.js'
import { processBatch } from './helpers.js'
import { useRecentFiles } from '../../hooks/useRecentFiles.js'
const OPERATIONS = [
    { id: 'compress-pdf', name: 'Compress PDF' },
    { id: 'grayscale-pdf', name: 'Grayscale PDF' },
    { id: 'rotate-pdf', name: 'Rotate PDF' },
    { id: 'watermark-pdf', name: 'Watermark PDF' },
    { id: 'page-numbers-pdf', name: 'Add Page Numbers' },
    { id: 'pdf-stamp', name: 'Stamp PDF' },
]

const DEFAULT_OPTIONS = {
    mode: 'rasterize',
    dpi: 120,
    quality: 0.7,

    angle: 90,
    range: '',

    text: 'CONFIDENTIAL',
    fontSize: 48,
    opacity: 0.25,
    color: '#888888',
    layout: 'center',

    position: 'bottom-center',
    format: 'n',
    start: 1,

    header: '',
    footer: '',
    batesPrefix: '',
    batesStart: 1,
    batesPadding: 4,
    headerPosition: 'top-center',
    footerPosition: 'bottom-center',
}

function Field({ label, children }) {
    return (
        <label className="block space-y-1">
            <span className="field-label">{label}</span>
            {children}
        </label>
    )
}

function BatchSettings({ operation, options, update }) {
    const selectClass = 'field-input'
    const inputClass = 'field-input'

    switch (operation) {
        case 'compress-pdf':
            return (
                <div className="card space-y-4 p-4">
                    <Field label="Compression method">
                        <select
                            className={selectClass}
                            value={options.mode}
                            onChange={(e) => update('mode', e.target.value)}
                        >
                            <option value="rasterize">Re-encode pages</option>
                            <option value="metadata">Strip metadata only (lossless)</option>
                        </select>
                    </Field>

                    {options.mode === 'rasterize' && (
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Resolution">
                                <select
                                    className={selectClass}
                                    value={options.dpi}
                                    onChange={(e) => update('dpi', e.target.value)}
                                >
                                    <option value={72}>72 dpi</option>
                                    <option value={96}>96 dpi</option>
                                    <option value={120}>120 dpi</option>
                                    <option value={150}>150 dpi</option>
                                    <option value={200}>200 dpi</option>
                                </select>
                            </Field>

                            <Field label={`JPEG quality: ${Math.round(Number(options.quality) * 100)}%`}>
                                <input
                                    type="range"
                                    min="0.3"
                                    max="0.95"
                                    step="0.05"
                                    value={options.quality}
                                    onChange={(e) => update('quality', e.target.value)}
                                    className="w-full accent-brand-600"
                                />
                            </Field>
                        </div>
                    )}
                </div>
            )

        case 'rotate-pdf':
            return (
                <div className="card grid gap-4 p-4 sm:grid-cols-2">
                    <Field label="Rotate by">
                        <select
                            className={selectClass}
                            value={options.angle}
                            onChange={(e) => update('angle', e.target.value)}
                        >
                            <option value={90}>90° clockwise</option>
                            <option value={180}>180°</option>
                            <option value={270}>270° counter-clockwise</option>
                        </select>
                    </Field>

                    <Field label="Pages (optional)">
                        <input
                            className={inputClass}
                            placeholder="All pages or 1-3,5"
                            value={options.range}
                            onChange={(e) => update('range', e.target.value)}
                        />
                    </Field>
                </div>
            )

        case 'watermark-pdf':
            return (
                <div className="card grid gap-4 p-4 sm:grid-cols-2">
                    <Field label="Watermark text">
                        <input
                            className={inputClass}
                            value={options.text}
                            onChange={(e) => update('text', e.target.value)}
                        />
                    </Field>

                    <Field label="Layout">
                        <select
                            className={selectClass}
                            value={options.layout}
                            onChange={(e) => update('layout', e.target.value)}
                        >
                            <option value="center">Centered</option>
                            <option value="tile">Tiled (repeat)</option>
                        </select>
                    </Field>

                    <Field label="Color">
                        <input
                            type="color"
                            className="field-input h-[42px] p-1"
                            value={options.color}
                            onChange={(e) => update('color', e.target.value)}
                        />
                    </Field>

                    <Field label={`Font size: ${options.fontSize}pt`}>
                        <input
                            type="range"
                            min="12"
                            max="120"
                            value={options.fontSize}
                            onChange={(e) => update('fontSize', e.target.value)}
                            className="w-full accent-brand-600"
                        />
                    </Field>

                    <Field label={`Opacity: ${Math.round(Number(options.opacity) * 100)}%`}>
                        <input
                            type="range"
                            min="0.05"
                            max="1"
                            step="0.05"
                            value={options.opacity}
                            onChange={(e) => update('opacity', e.target.value)}
                            className="w-full accent-brand-600"
                        />
                    </Field>

                    <Field label={`Angle: ${options.angle}°`}>
                        <input
                            type="range"
                            min="0"
                            max="90"
                            value={options.angle}
                            onChange={(e) => update('angle', e.target.value)}
                            className="w-full accent-brand-600"
                        />
                    </Field>
                </div>
            )

        case 'page-numbers-pdf':
            return (
                <div className="card grid gap-4 p-4 sm:grid-cols-2">
                    <Field label="Position">
                        <select
                            className={selectClass}
                            value={options.position}
                            onChange={(e) => update('position', e.target.value)}
                        >
                            <option value="bottom-center">Bottom center</option>
                            <option value="bottom-right">Bottom right</option>
                            <option value="bottom-left">Bottom left</option>
                            <option value="top-center">Top center</option>
                            <option value="top-right">Top right</option>
                            <option value="top-left">Top left</option>
                        </select>
                    </Field>

                    <Field label="Format">
                        <select
                            className={selectClass}
                            value={options.format}
                            onChange={(e) => update('format', e.target.value)}
                        >
                            <option value="n">1, 2, 3…</option>
                            <option value="page-n">Page 1, Page 2…</option>
                            <option value="n-of-total">1 of N…</option>
                        </select>
                    </Field>

                    <Field label={`Font size: ${options.fontSize}pt`}>
                        <input
                            type="range"
                            min="8"
                            max="24"
                            value={options.fontSize}
                            onChange={(e) => update('fontSize', e.target.value)}
                            className="w-full accent-brand-600"
                        />
                    </Field>

                    <Field label="Start at">
                        <input
                            type="number"
                            min="0"
                            className={inputClass}
                            value={options.start}
                            onChange={(e) => update('start', e.target.value)}
                        />
                    </Field>
                </div>
            )

        case 'pdf-stamp':
            return (
                <div className="card space-y-4 p-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Header text">
                            <input
                                className={inputClass}
                                placeholder="e.g. Confidential"
                                value={options.header}
                                onChange={(e) => update('header', e.target.value)}
                            />
                        </Field>

                        <Field label="Header position">
                            <select
                                className={selectClass}
                                value={options.headerPosition}
                                onChange={(e) => update('headerPosition', e.target.value)}
                            >
                                <option value="top-center">Top center</option>
                                <option value="top-left">Top left</option>
                                <option value="top-right">Top right</option>
                            </select>
                        </Field>

                        <Field label="Footer text">
                            <input
                                className={inputClass}
                                placeholder="e.g. Page {page} of {total}"
                                value={options.footer}
                                onChange={(e) => update('footer', e.target.value)}
                            />
                        </Field>

                        <Field label="Footer position">
                            <select
                                className={selectClass}
                                value={options.footerPosition}
                                onChange={(e) => update('footerPosition', e.target.value)}
                            >
                                <option value="bottom-center">Bottom center</option>
                                <option value="bottom-left">Bottom left</option>
                                <option value="bottom-right">Bottom right</option>
                                <option value="top-center">Top center</option>
                                <option value="top-left">Top left</option>
                                <option value="top-right">Top right</option>
                            </select>
                        </Field>

                        <Field label="Bates prefix">
                            <input
                                className={inputClass}
                                placeholder="e.g. DOC-"
                                value={options.batesPrefix}
                                onChange={(e) => update('batesPrefix', e.target.value)}
                            />
                        </Field>

                        <Field label="Bates start">
                            <input
                                type="number"
                                min="0"
                                className={inputClass}
                                value={options.batesStart}
                                onChange={(e) => update('batesStart', e.target.value)}
                            />
                        </Field>

                        <Field label="Zero-pad to">
                            <input
                                type="number"
                                min="1"
                                max="12"
                                className={inputClass}
                                value={options.batesPadding}
                                onChange={(e) => update('batesPadding', e.target.value)}
                            />
                        </Field>

                        <Field label={`Font size: ${options.fontSize}pt`}>
                            <input
                                type="range"
                                min="6"
                                max="24"
                                value={options.fontSize}
                                onChange={(e) => update('fontSize', e.target.value)}
                                className="w-full accent-brand-600"
                            />
                        </Field>
                    </div>

                    <Note type="info">
                        Tokens: {'{page}'} = page number, {'{total}'} = total pages, {'{date}'} = today's date.
                    </Note>
                </div>
            )

        default:
            return (
                <Note type="info">
                    Grayscale does not require additional settings.
                </Note>
            )
    }
}

export default function BatchPdfProcessing() {
    const [files, setFiles] = useState([])
    const [operation, setOperation] = useState('compress-pdf')
    const [options, setOptions] = useState({ ...DEFAULT_OPTIONS })
    const [statuses, setStatuses] = useState([])

    const { running, progress, error, result, run, reset } = useJob()
    const { trackFiles } = useRecentFiles()

    const update = (key, value) => {
        setOptions((previous) => ({
            ...previous,
            [key]: value,
        }))
    }

    const pickFiles = (selectedFiles) => {
        setFiles((previous) => {
            const combined = [...previous, ...selectedFiles]
            const unique = new Map()

            combined.forEach((file) => {
                const key = `${file.name}-${file.size}-${file.lastModified}`
                if (!unique.has(key)) unique.set(key, file)
            })

            return [...unique.values()]
        })

        setStatuses([])
        reset()
    }

    const removeFile = (index) => {
        setFiles((previous) => previous.filter((_, i) => i !== index))
        setStatuses([])
        reset()
    }

    const clearFiles = () => {
        setFiles([])
        setStatuses([])
        reset()
    }

    const changeOperation = (value) => {
        setOperation(value)
        setOptions({ ...DEFAULT_OPTIONS })
        setStatuses([])
        reset()
    }


    const go = async () => {
        setStatuses(
            files.map((file) => ({
                name: file.name,
                status: 'pending',
                error: null,
            })),
        )

        const output = await run(async (onProgress) => {
            const batchResult = await processBatch(
                files,
                operation,
                options,
                onProgress,
                (update) => {
                    setStatuses((previous) =>
                        previous.map((item, index) =>
                            index === update.index
                                ? { ...item, ...update }
                                : item,
                        ),
                    )
                },
            )

            if (!batchResult.zipBlob) {
                throw new Error('No files were processed successfully. Check the individual errors.')
            }

            return {
                blob: batchResult.zipBlob,
                filename: 'batch-processed.zip',
                successfulCount: batchResult.successfulFiles.length,
                failedCount: batchResult.failures.length,
                successfulSourceFiles: batchResult.successfulSourceFiles,
            }
        })

        if (output?.successfulSourceFiles?.length > 0) {
            await trackFiles(output.successfulSourceFiles, 'batch-pdf-processing')
        }
    }
    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-lg font-semibold">Batch PDF Processing</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Apply one operation to multiple PDFs and download the successful results together.
                </p>
            </div>

            <Dropzone
                onFiles={pickFiles}
                accept="application/pdf,.pdf"
                multiple
                label="Drop multiple PDFs here or click to browse"
                icon="fileText"
                hint="Select multiple PDF files to process them together."
            />

            {files.length > 0 && (
                <div className="card space-y-3 p-4">
                    <div className="flex items-center justify-between gap-3">
                        <h3 className="text-sm font-semibold">
                            Selected files ({files.length})
                        </h3>

                        <button
                            type="button"
                            className="text-sm text-red-600 hover:underline"
                            onClick={clearFiles}
                            disabled={running}
                        >
                            Clear all
                        </button>
                    </div>

                    <div className="space-y-2">
                        {files.map((file, index) => {
                            const status = statuses[index]?.status || 'pending'
                            const statusIcon = {
                                pending: 'clock',
                                processing: 'loader',
                                success: 'check-circle',
                                error: 'x-circle',
                            }[status]

                            const statusColor = {
                                pending: 'text-slate-400',
                                processing: 'text-brand-600',
                                success: 'text-green-600',
                                error: 'text-red-600',
                            }[status]

                            return (
                                <div
                                    key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                                    className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700"
                                >
                                    <Icon
                                        name="fileText"
                                        className="mt-0.5 h-5 w-5 shrink-0 text-brand-600"
                                    />

                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium">{file.name}</p>
                                        <p className="text-xs text-slate-400">
                                            {formatBytes(file.size)}
                                        </p>

                                        {statuses[index]?.error && (
                                            <p className="mt-1 text-xs text-red-600">
                                                {statuses[index].error}
                                            </p>
                                        )}

                                        {statuses[index]?.outputName && (
                                            <p className="mt-1 truncate text-xs text-green-600">
                                                Output: {statuses[index].outputName}
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex shrink-0 items-center gap-2">
                                        <span className={`text-xs capitalize ${statusColor}`}>
                                            {status}
                                        </span>

                                        <Icon
                                            name={statusIcon}
                                            className={`h-4 w-4 ${statusColor}`}
                                        />

                                        {!running && (
                                            <button
                                                type="button"
                                                onClick={() => removeFile(index)}
                                                className="ml-1 text-slate-400 hover:text-red-600"
                                                aria-label={`Remove ${file.name}`}
                                            >
                                                <Icon name="x" className="h-4 w-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}

            <div className="card space-y-4 p-4">
                <Field label="Choose operation">
                    <select
                        className="field-input"
                        value={operation}
                        onChange={(e) => changeOperation(e.target.value)}
                        disabled={running}
                    >
                        {OPERATIONS.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </select>
                </Field>

                <BatchSettings
                    operation={operation}
                    options={options}
                    update={update}
                />
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    className="btn-primary"
                    onClick={go}
                    disabled={running || files.length === 0}
                >
                    <Icon name="layers" className="h-4 w-4" />
                    {running ? 'Processing...' : `Process ${files.length} PDFs`}
                </button>

                {result?.blob && !running && (
                    <DownloadButton result={result} />
                )}
            </div>

            {running && progress && (
                <Progress
                    value={progress.value}
                    message={progress.message}
                />
            )}

            {error && (
                <Note type="error" title="Batch processing failed">
                    {error}
                </Note>
            )}

            {result && !running && (
                <Note type="success" title="Batch processing completed">
                    {result.successfulCount} file(s) processed successfully.
                    {result.failedCount > 0 && ` ${result.failedCount} file(s) failed.`}
                    {' '}Download the ZIP to get your successful outputs.
                </Note>
            )}

            {!running && statuses.some((item) => item.status === 'error') && (
                <Note type="warning" title="Some files could not be processed">
                    Failed files are listed above. Other successful files can still be downloaded.
                </Note>
            )}
        </div>
    )
}
