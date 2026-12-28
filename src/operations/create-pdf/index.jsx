import { useRef, useState } from 'react'

import Progress from '../../components/Progress.jsx'
import Note from '../../components/Note.jsx'
import Icon from '../../components/Icon.jsx'
import DownloadButton from '../../components/DownloadButton.jsx'

import { useJob } from '../../hooks/useJob.js'
import { createPdf } from './helpers.js'

const INITIAL_CONTENT = `
  <h1>My Document</h1>
  <p>Start writing your document here.</p>
`

const MAX_IMAGE_SIZE = 5 * 1024 * 1024

export default function CreatePdf() {
  const editorRef = useRef(null)
  const imageInputRef = useRef(null)
  const selectionRef = useRef(null)

  const [html, setHtml] = useState(INITIAL_CONTENT)
  const [pageSize, setPageSize] = useState('A4')
  const [fontSize, setFontSize] = useState(11)
  const [localError, setLocalError] = useState(null)

  const {
    running,
    progress,
    error,
    result,
    run,
    reset,
  } = useJob()

  const updateContent = () => {
    setHtml(editorRef.current?.innerHTML || '')
    reset()
  }

  const saveSelection = () => {
    const selection = window.getSelection()

    if (!selection || selection.rangeCount === 0) return

    const range = selection.getRangeAt(0)

    if (editorRef.current?.contains(range.commonAncestorContainer)) {
      selectionRef.current = range.cloneRange()
    }
  }

  const restoreSelection = () => {
    const editor = editorRef.current
    const selection = window.getSelection()

    if (!editor || !selection) return

    editor.focus()

    if (selectionRef.current) {
      selection.removeAllRanges()
      selection.addRange(selectionRef.current)
    }
  }

  const format = (command, value = null) => {
    editorRef.current?.focus()

    document.execCommand(command, false, value)

    updateContent()
  }

  const formatBlock = (tag) => {
    format('formatBlock', `<${tag}>`)
  }

  const insertImage = (event) => {
    const file = event.target.files?.[0]

    event.target.value = ''

    if (!file) return

    setLocalError(null)

    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setLocalError('Please select a PNG or JPEG image.')
      return
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setLocalError('Image size must be 5 MB or less.')
      return
    }

    const reader = new FileReader()

    reader.onload = () => {
      const editor = editorRef.current

      if (!editor) return

      restoreSelection()

      const image = document.createElement('img')

      image.src = reader.result
      image.alt = 'Inserted image'
      image.style.maxWidth = '100%'
      image.style.height = 'auto'

      const selection = window.getSelection()

      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0)

        range.deleteContents()
        range.insertNode(image)
        range.setStartAfter(image)
        range.collapse(true)

        selection.removeAllRanges()
        selection.addRange(range)
      } else {
        editor.appendChild(image)
      }

      updateContent()
    }

    reader.onerror = () => {
      setLocalError('Could not read the selected image.')
    }

    reader.readAsDataURL(file)
  }

  const handlePaste = (event) => {
    // Paste plain text only. This prevents pasted remote images,
    // external HTML resources, and unsupported markup from loading.
    event.preventDefault()

    const text = event.clipboardData?.getData('text/plain') || ''

    document.execCommand('insertText', false, text)

    updateContent()
  }

  const go = () => {
    const currentHtml = editorRef.current?.innerHTML || ''

    setLocalError(null)

    run((onProgress) =>
      createPdf(
        currentHtml,
        {
          pageSize,
          fontSize: Number(fontSize),
        },
        onProgress,
      ).then((blob) => ({
        blob,
        filename: 'document.pdf',
      })),
    )
  }

  const editorDocument = new DOMParser().parseFromString(
    html,
    'text/html',
  )

  const hasContent =
    editorDocument.body.textContent.trim().length > 0 ||
    editorDocument.body.querySelector('img') !== null

  return (
    <div className="space-y-6">

      {/* Formatting toolbar */}
      <div className="flex flex-wrap items-center gap-2">

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => format('bold')}
          title="Bold"
        >
          <strong>B</strong>
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => format('italic')}
          title="Italic"
        >
          <em>I</em>
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => format('underline')}
          title="Underline"
        >
          <u>U</u>
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => formatBlock('h1')}
        >
          H1
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => formatBlock('h2')}
        >
          H2
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => formatBlock('p')}
        >
          Paragraph
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => format('insertUnorderedList')}
        >
          Bullet list
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => format('insertOrderedList')}
        >
          Numbered list
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => formatBlock('blockquote')}
        >
          Quote
        </button>

        <button
          type="button"
          className="btn-secondary"
          onMouseDown={(event) => {
            saveSelection()
            event.preventDefault()
          }}
          onClick={() => imageInputRef.current?.click()}
        >
          <Icon name="image" className="h-4 w-4" />
          Insert image
        </button>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg"
          className="sr-only"
          onChange={insertImage}
        />

      </div>

      {/* Editor */}
      <div className="space-y-2">

        <label className="field-label">
          Document editor
        </label>

        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label="Document editor"
          aria-multiline="true"
          className="field-input min-h-96 space-y-3 overflow-y-auto bg-white p-6 text-base leading-relaxed text-slate-900 dark:bg-slate-950 dark:text-slate-100"
          dangerouslySetInnerHTML={{
            __html: INITIAL_CONTENT,
          }}
          onInput={updateContent}
          onKeyUp={saveSelection}
          onMouseUp={saveSelection}
          onPaste={handlePaste}
        />

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Write, format, and insert local PNG/JPEG images.
          Pasted content is treated as plain text.
        </p>

      </div>

      {/* Image error */}
      {localError && (
        <Note type="error" title="Image error">
          {localError}
        </Note>
      )}

      {/* PDF settings */}
      <div className="card p-4">

        <div className="grid gap-4 sm:grid-cols-2">

          <label className="space-y-1">

            <span className="field-label">
              Page size
            </span>

            <select
            className="field-input"
            value={pageSize}
            onChange={(event) => {
                setPageSize(event.target.value)
                reset()
            }}
            >
            <option value="A4">A4</option>
            <option value="Letter">Letter</option>
            <option value="Legal">Legal</option>
            </select>

          </label>

          <label className="space-y-1">

            <span className="field-label">
              Base font size: {fontSize}pt
            </span>

            <input
              type="range"
              min="9"
              max="14"
              value={fontSize}
              onChange={(event) => {
                setFontSize(event.target.value)
                reset()
             }}
              className="w-full accent-brand-600"
            />

          </label>

        </div>

      </div>

      {/* Layout note */}
      <Note type="info" title="Layout fidelity">
        Text formatting, headings, lists, and embedded images are
        reflowed into a readable PDF. Exact CSS styling, custom fonts,
        and precise positioning are not preserved.
      </Note>

      {/* Create PDF */}
      <div className="flex flex-wrap items-center gap-3">

        <button
          type="button"
          className="btn-primary"
          onClick={go}
          disabled={running || !hasContent}
        >
          <Icon name="fileText" className="h-4 w-4" />
          Create PDF
        </button>

        {result && !running && (
          <DownloadButton result={result} />
        )}

      </div>

      {/* Progress */}
      {running && progress && (
        <Progress
          value={progress.value}
          message={progress.message}
        />
      )}

      {/* Job error */}
      {error && (
        <Note type="error" title="Could not create the PDF">
          {error}
        </Note>
      )}

    </div>
  )
}