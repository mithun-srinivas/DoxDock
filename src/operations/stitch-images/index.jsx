import ImageEditor from '../../components/ImageEditor.jsx'
import { render } from './helpers.js'
const fields = {
  direction: { label: 'Layout', choices: { vertical: 'Vertical', horizontal: 'Horizontal' } },
  gap: { label: 'Gap (px)', min: 0, max: 1000 },
  color: { label: 'Background', type: 'color' },
}
const defaults = { direction: 'vertical', gap: 8, color: '#ffffff' }
export default function StitchImages() {
  return <ImageEditor fields={fields} defaults={defaults} render={render} suffix="stitch-images" multiple />
}
