export default {
  id: 'compress-pdf',
  name: 'Compress PDF',
  description: 'Shrink a PDF by re-encoding page images and stripping metadata.',
  category: 'pdf',
  icon: 'compress',
  order: 7,
  notes:
    'Results vary by document. Re-encoding pages rasterizes them, so text becomes non-selectable. Target-size mode tries several image quality and resolution settings entirely on your device and reports when the requested size cannot be reached.',
}
