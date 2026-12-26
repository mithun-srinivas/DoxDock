import { loadPdf, pdfjsLib } from '../../lib/pdfjs.js'

const METADATA_FIELDS = [
  ['title', 'Title'],
  ['author', 'Author'],
  ['subject', 'Subject'],
  ['keywords', 'Keywords'],
  ['creator', 'Creator'],
  ['producer', 'Producer'],
  ['creationDate', 'Creation date'],
  ['modificationDate', 'Modified'],
]

/** Normalize PDF.js document information into displayable metadata rows. */
export function getPdfMetadata(info = {}, xmpMetadata = null) {
  const values = {
    title: info.Title,
    author: info.Author,
    subject: info.Subject,
    keywords: info.Keywords,
    creator: info.Creator,
    producer: info.Producer,
    creationDate: info.CreationDate,
    modificationDate: info.ModDate,
  }

  // XMP is useful when the corresponding Info dictionary value is absent.
  if (xmpMetadata?.get) {
    for (const key of ['title', 'author', 'subject', 'keywords', 'creator', 'producer', 'creationDate', 'modificationDate']) {
      if (!values[key]) {
        try {
          values[key] = xmpMetadata.get(key)
        } catch {
          // Some PDF.js metadata implementations do not expose every key.
        }
      }
    }
  }

  return METADATA_FIELDS
    .map(([key, label]) => ({ key, label, value: values[key] == null ? '' : String(values[key]).trim() }))
    .filter((item) => item.value.length > 0)
}

/** Read page dimensions in PDF points, respecting each page's rotation. */
export async function getPdfPageInfo(pdf) {
  const pages = []
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber)
    const viewport = page.getViewport({ scale: 1 })
    const width = Number(viewport.width.toFixed(2))
    const height = Number(viewport.height.toFixed(2))
    pages.push({
      pageNumber,
      width,
      height,
      orientation: Math.abs(width - height) < 0.01 ? 'Square' : width > height ? 'Landscape' : 'Portrait',
      rotation: page.rotate || 0,
    })
  }
  return pages
}

/** Collect readable names of embedded PDF fonts. */
export async function getPdfEmbeddedFonts(pdf) {
  const fonts = new Set()

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber)
    const operatorList = await page.getOperatorList()

    for (let i = 0; i < operatorList.fnArray.length; i += 1) {
      if (operatorList.fnArray[i] !== pdfjsLib.OPS.setFont) continue

      const fontId = operatorList.argsArray[i]?.[0]
      if (!fontId) continue

      try {
        const font = page.commonObjs.get(fontId)

        if (font?.attached) {
          const name = font.name || font.fontExtraProperties?.name

          if (name && name.toLowerCase() !== 'sans-serif') {
            fonts.add(name)
          }          
        }
      } catch {
        // Ignore fonts that cannot be resolved.
      }
    }
  }

  return [...fonts].sort((a, b) => a.localeCompare(b))
}

/** Read-only inspection entry point. The original File/bytes are never written. */
export async function inspectPdf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const header = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 1024)))
  const version = header.match(/%PDF-(\d\.\d)/)?.[1] || 'Unknown'

  let pdf
  try {
    pdf = await loadPdf(bytes)
  } catch (error) {
    if (error?.name === 'PasswordException') {
      return { version, encrypted: true, pages: [], metadata: [], fonts: [], pageCount: null }
    }

    throw new Error(
      'Could not read this PDF. It may be damaged or use unsupported encryption.',
      { cause: error },
    )
  }

  try {
    const { info, metadata } = await pdf.getMetadata()
    const pages = await getPdfPageInfo(pdf)
    const fonts = await getPdfEmbeddedFonts(pdf)

    return {
      version: info?.PDFFormatVersion || version,
      encrypted: Boolean(info?.EncryptFilterName),
      pages,
      metadata: getPdfMetadata(info, metadata),
      fonts,
      pageCount: pdf.numPages,
    }
  } finally {
    await pdf.destroy()
  }
}