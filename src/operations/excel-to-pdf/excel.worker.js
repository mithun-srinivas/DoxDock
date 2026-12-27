import { convertWorkbook } from './convert.js'
import { createGlyphPainter } from './glyphs.js'
import { listSheets } from './readWorkbook.js'

// Reading, layout and PDF writing all happen here, so the page never freezes.
self.onmessage = async (event) => {
  const { type, file, options } = event.data || {}
  try {
    if (type === 'list') {
      self.postMessage({ type: 'done', result: await listSheets(file) })
      return
    }
    const onProgress = (value, message) => self.postMessage({ type: 'progress', value, message })
    const { bytes, pages, notices } = await convertWorkbook(file, options, onProgress, createGlyphPainter())
    const blob = new Blob([bytes], { type: 'application/pdf' })
    self.postMessage({ type: 'done', result: { blob, pages, notices } })
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message || 'The conversion failed.' })
  }
}
