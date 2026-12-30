export default {
  id: 'edit-scanned-pdf',
  name: 'Edit Scanned PDF',
  description: 'Edit existing text in scanned PDFs using local OCR cover-and-retype.',
  category: 'pdf',
  icon: 'pencil',
  order: 1,
  notes:
    'Uses local OCR (cover-and-retype) rather than true glyph editing. OCR accuracy varies on noisy or skewed scans, and replacement text uses standard PDF fonts (Helvetica, Times, or Courier) that will not perfectly match the original scan.',
}
