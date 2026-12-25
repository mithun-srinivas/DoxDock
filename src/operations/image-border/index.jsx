import ImageEditor from '../../components/ImageEditor.jsx'
import { render } from './helpers.js'
const fields = {
  border: { label: 'Border (px)', min: 0, max: 2000 },
  color: { label: 'Border colour', type: 'color' },
  padding: { label: 'Inner padding (px)', min: 0, max: 2000 },
  inner: { label: 'Padding colour', type: 'color', show: (v) => v.padding > 0 },
}
const defaults = { border: 12, color: '#19324b', padding: 4, inner: '#ffffff' }
export default function ImageBorder() {
  return <ImageEditor fields={fields} defaults={defaults} render={render} suffix="image-border" />
}
