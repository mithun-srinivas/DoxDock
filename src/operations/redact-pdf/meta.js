export default {
  id: 'redact-pdf',
  name: 'Redact PDF',
  description: 'Draw black boxes over sensitive content and burn them in permanently.',
  category: 'pdf',
  icon: 'eraser',
  order: 28,
  notes:
    'Redacted pages are rasterised at 150 dpi: each affected page is rendered to a JPEG, the black boxes are drawn into the pixel layer, and the image replaces the original page. The underlying text, images and vectors on those pages are gone — not an overlay. Un-redacted pages are copied as-is so their text stays selectable and the file stays smaller. To prevent inter-page links from silently pulling original content into the output as indirect objects, all annotations (links, form widgets) are stripped from copied pages — hyperlinks on clean pages will not work in the output. Font rendering on rasterised pages may differ slightly from the original.',
}
