import PdfOperation from '../../components/PdfOperation.jsx'
import { insert } from './helpers.js'
const fields = {
  mode: {
    label: 'Insert blank pages',
    choices: {
      start: 'At the start',
      end: 'At the end',
      after: 'After a specific page',
      every: 'After every N pages',
    },
  },
  n: { label: 'Page number or interval', min: 1, show: (v) => ['every', 'after'].includes(v.mode) },
  size: { label: 'Paper size', choices: { match: 'Match adjacent page', A4: 'A4', Letter: 'Letter' } },
}
export default function InsertBlanks() {
  return (
    <PdfOperation
      fields={fields}
      defaults={{ mode: 'end', n: 1, size: 'match' }}
      action="Insert blank pages"
      convert={insert}
      suffix="blanks"
    />
  )
}
