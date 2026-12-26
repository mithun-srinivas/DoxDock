import { PDFDocument, degrees } from 'pdf-lib'

/** Rebuild a PDF from arranged page items; repeated source indexes duplicate pages. */
export async function buildFromOrder(file, items, onProgress) {
  if (!Array.isArray(items) || !items.length) throw new Error('You deleted every page — keep at least one.')
  const src = await PDFDocument.load(await file.arrayBuffer())
  const pageCount = src.getPageCount()
  if (!pageCount) throw new Error('This PDF has no pages.')

  for (const item of items) {
    if (!Number.isInteger(item?.pageIndex) || item.pageIndex < 0 || item.pageIndex >= pageCount) {
      throw new Error('The page selection is invalid.')
    }
    const rotation = item.rotation ?? 0
    if (!Number.isInteger(rotation) || rotation % 90 !== 0) {
      throw new Error('Page rotation must be a multiple of 90 degrees.')
    }
  }

  const out = await PDFDocument.create()
  onProgress?.(0.3, 'Assembling pages…')
  const pages = await out.copyPages(
    src,
    items.map((item) => item.pageIndex),
  )
  pages.forEach((page, index) => {
    const rotation = items[index].rotation ?? 0
    if (rotation) {
      const current = page.getRotation().angle
      page.setRotation(degrees((((current + rotation) % 360) + 360) % 360))
    }
    out.addPage(page)
  })
  onProgress?.(0.8, 'Saving…')
  const bytes = await out.save()
  return new Blob([bytes], { type: 'application/pdf' })
}
