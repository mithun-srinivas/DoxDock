import ImageEditor from '../../components/ImageEditor.jsx'
import { render } from './helpers.js'
const fields = {
  width: { label: 'Width (px)', min: 1, max: 16384 },
  height: { label: 'Height (px)', min: 1, max: 16384 },
  color: { label: 'Fill colour', type: 'color' },
  label: { label: 'Show size label', type: 'checkbox' },
}
const defaults = { width: 800, height: 600, color: '#375574', label: true }
export default function PlaceholderImage() {
  return (
    <ImageEditor fields={fields} defaults={defaults} render={render} suffix="placeholder-image" generate />
  )
}
