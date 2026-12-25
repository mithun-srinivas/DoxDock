import ImageEditor from '../../components/ImageEditor.jsx'
import { render, presets } from './helpers.js'
const fields = {
  preset: {
    label: 'Preset',
    choices: Object.fromEntries(
      Object.entries(presets).map(([key, dims]) => [key, key + ' · ' + dims.join(' × ')]),
    ),
  },
  mode: { label: 'Sizing', choices: { fill: 'Fill · centre crop', fit: 'Fit · letterbox' } },
  color: { label: 'Background', type: 'color' },
}
const defaults = { preset: 'Instagram post', mode: 'fill', color: '#ffffff' }
export default function SocialResizer() {
  return <ImageEditor fields={fields} defaults={defaults} render={render} suffix="social-resizer" />
}
