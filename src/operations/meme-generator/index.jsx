import ImageEditor from '../../components/ImageEditor.jsx'
import { render } from './helpers.js'
const fields = {
  top: { label: 'Top caption', type: 'text' },
  bottom: { label: 'Bottom caption', type: 'text' },
  size: { label: 'Font size (%)', type: 'range', min: 2, max: 30 },
}
const defaults = { top: '', bottom: '', size: 10 }
export default function MemeGenerator() {
  return <ImageEditor fields={fields} defaults={defaults} render={render} suffix="meme-generator" />
}
