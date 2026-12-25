import PdfOperation from '../../components/PdfOperation.jsx'
import { reverse } from './helpers.js'
export default function ReversePdf() {
  return <PdfOperation action="Reverse pages" suffix="reversed" convert={reverse} />
}
