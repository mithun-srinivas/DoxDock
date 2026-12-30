export default {
  id: 'pdf-to-html',
  name: 'PDF → HTML',
  description: 'Convert PDF documents into standalone HTML files.',
  category: 'pdf',
  icon: 'fileCode',
  order: 12,
  notes:
    'Converts PDF text into semantic or positioned HTML and embeds rendered page images as data URIs. Semantic mode prioritizes readable, responsive text. Positioned mode attempts to preserve original text placement. Complex layouts, font metrics, and overlapping elements may not be reproduced perfectly. Scanned PDFs without a text layer retain their rendered appearance but do not produce OCR text.',
}
