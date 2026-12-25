import { PDFDocument } from 'pdf-lib'
export async function editPdf(file, edit, progress) {
  progress?.(0.1, 'Reading pages…')
  const pdf = await PDFDocument.load(await file.arrayBuffer())
  if (!pdf.getPageCount()) throw new Error('This document has no pages.')
  progress?.(0.4, 'Updating pages…')
  await edit(pdf)
  progress?.(0.8, 'Saving PDF…')
  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
