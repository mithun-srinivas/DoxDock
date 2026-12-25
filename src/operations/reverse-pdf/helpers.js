import { editPdf } from '../../lib/pdfEdit.js'
export function reverse(file, options, progress) {
  return editPdf(
    file,
    (pdf) => {
      const pages = pdf.getPages().slice().reverse()
      for (let i = pages.length - 1; i >= 0; i--) pdf.removePage(i)
      for (const page of pages) pdf.addPage(page)
    },
    progress,
  )
}
