export default {
  id: 'svg-to-image',
  name: 'SVG to Image / PDF',
  description: 'Convert SVG files to crisp PNG, JPEG, WebP, or PDF locally.',
  category: 'image',
  icon: 'code',
  order: 55,
  notes:
    'Scripts, foreignObject, and event handlers are stripped before rendering. External fonts or images referenced inside an SVG are not fetched to keep everything 100% offline.',
}