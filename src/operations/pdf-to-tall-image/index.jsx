import PdfOperation from '../../components/PdfOperation.jsx'
import { tall } from './helpers.js'
const fields = {
  scale: { label: 'Render scale', choices: { 0.25: '25%', 0.5: '50%', 1: '100%', 1.5: '150%', 2: '200%' } },
  gap: { label: 'Page gap (px)', min: 0, max: 1000 },
}
export default function TallImage() {
  return (
    <PdfOperation
      image
      fields={fields}
      defaults={{ scale: '1', gap: 8 }}
      action="Create tall PNG"
      suffix="tall"
      convert={tall}
    />
  )
}
