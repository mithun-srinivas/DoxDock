export default {
  id: 'heic-to-image',
  name: 'HEIC to JPG / PNG',
  description: 'Convert Apple HEIC/HEIF photos to JPEG or PNG.',
  category: 'image',
  icon: 'convert',
  order: 23,
  notes:
    'Decoded locally in your browser using libheif (WASM). Multi-image HEIC containers (such as Live Photos or bursts) export the primary frame.',
}
