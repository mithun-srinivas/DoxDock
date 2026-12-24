export default {
  id: 'pdf-to-epub',
  name: 'PDF → EPUB',
  description: 'Convert a text-based PDF into a reflowable EPUB 3 ebook.',
  category: 'pdf',
  icon: 'fileOut',
  order: 12,
  notes:
    'Creates a reflowable EPUB 3 ebook from a PDF’s selectable text, with basic headings and extracted images where possible. The original page layout, columns, tables, and precise image placement may not be preserved. Scanned/image-only PDFs are not supported because DoxDock does no OCR.',
}
