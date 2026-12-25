import ImageEditor from '../../components/ImageEditor.jsx'
import { render } from './helpers.js'
const fields = {
  shadows: { label: 'Shadows', type: 'color' },
  highlights: { label: 'Highlights', type: 'color' },
}
const defaults = { shadows: '#262356', highlights: '#ffb688' }
export default function Duotone() {
  return <ImageEditor fields={fields} defaults={defaults} render={render} suffix="duotone" />
}
