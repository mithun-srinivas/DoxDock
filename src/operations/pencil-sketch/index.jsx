import ImageEditor from '../../components/ImageEditor.jsx'
import { render } from './helpers.js'
const fields = { strength: { label: 'Outline strength (%)', type: 'range', min: 5, max: 250 } }
const defaults = { strength: 90 }
export default function PencilSketch() {
  return <ImageEditor fields={fields} defaults={defaults} render={render} suffix="pencil-sketch" />
}
