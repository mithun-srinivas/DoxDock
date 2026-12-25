import PdfOperation from '../../components/PdfOperation.jsx'
import { margins } from './helpers.js'
const side = (label) => ({ label, min: 0, step: 0.1, show: (v) => v.separate })
const fields = {
  unit: { label: 'Unit', choices: { mm: 'Millimetres', in: 'Inches' } },
  separate: { label: 'Set each side separately', type: 'checkbox' },
  margin: { label: 'Minimum margin', min: 0, step: 0.1, show: (v) => !v.separate },
  top: side('Top'),
  bottom: side('Bottom'),
  left: side('Left'),
  right: side('Right'),
}
export default function Margins() {
  return (
    <PdfOperation
      action="Add margins"
      fields={fields}
      defaults={{ unit: 'mm', separate: false, margin: 10, left: 10, right: 10, top: 10, bottom: 10 }}
      convert={margins}
      suffix="margins"
    />
  )
}
