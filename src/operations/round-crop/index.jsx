import ImageEditor from '../../components/ImageEditor.jsx'
import { render } from './helpers.js'
const fields = {
  shape: { label: 'Shape', choices: { circle: 'Circle', rounded: 'Rounded corners' } },
  radius: { label: 'Corner radius (px)', min: 0, max: 16000, show: (v) => v.shape === 'rounded' },
}
const defaults = { shape: 'circle', radius: 24 }
export default function RoundCrop() {
  return <ImageEditor fields={fields} defaults={defaults} render={render} suffix="round-crop" />
}
