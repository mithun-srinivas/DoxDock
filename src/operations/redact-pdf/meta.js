export default {
  id: 'redact-pdf',
  name: 'Redact PDF',
  description: 'Draw black boxes over sensitive content and burn them in permanently.',
  category: 'pdf',
  icon: 'eraser',
  order: 28,
  notes:
    'Redacted pages are rasterized at 150 dpi: each affected page is rendered to a JPEG, the black boxes are drawn on top in the pixel layer, and the image replaces the original page. The underlying text, images, and vector objects on those pages are gone — not just covered. Un-redacted pages are carried over as-is using pdf-lib, so their text stays selectable and the file stays smaller. Because redaction requires rasterizing, font rendering on affected pages may differ slightly from the original.',
}
