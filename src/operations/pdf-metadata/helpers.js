import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib'

/** Editable document-info fields. */
export const METADATA_FIELDS = [
  { key: 'title', label: 'Title' },
  { key: 'author', label: 'Author' },
  { key: 'subject', label: 'Subject' },
  { key: 'keywords', label: 'Keywords', hint: 'Comma-separated' },
  { key: 'creator', label: 'Creator', hint: 'The app that created the original document' },
  { key: 'producer', label: 'Producer', hint: 'The app that produced the PDF' },
  { key: 'language', label: 'Document language', hint: 'Example: en-IN' },
]

export function emptyMetadata() {
  return {
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
    language: '',
  }
}

async function loadDoc(file) {
  try {
    return await PDFDocument.load(await file.arrayBuffer(), {
      updateMetadata: false,
    })
  } catch {
    throw new Error('Could not read this PDF. Encrypted PDFs are not supported.')
  }
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function readExistingXmp(doc) {
  const metadataRef = doc.catalog.get(PDFName.of('Metadata'))

  if (!metadataRef) return ''

  try {
    const stream = doc.context.lookup(metadataRef, PDFRawStream)
    return new TextDecoder().decode(decodePDFRawStream(stream).decode())
  } catch {
    return ''
  }
}

function createXmp(title, language) {
  const languageProperty = language
    ? `
      <dc:language>
        <rdf:Bag>
          <rdf:li>${escapeXml(language)}</rdf:li>
        </rdf:Bag>
      </dc:language>`
    : ''

  return `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:title>
        <rdf:Alt>
          <rdf:li xml:lang="x-default">${escapeXml(title)}</rdf:li>
        </rdf:Alt>
      </dc:title>${languageProperty}
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`
}

function updateXmpProperty(xmp, propertyName, propertyValue) {
  const propertyPattern = new RegExp(
    `<dc:${propertyName}(?:\\s[^>]*)?>[\\s\\S]*?<\\/dc:${propertyName}>`,
    'i',
  )

  if (propertyPattern.test(xmp)) {
    if (!propertyValue) {
      return xmp.replace(propertyPattern, '')
    }

    return xmp.replace(propertyPattern, propertyValue)
  }

  if (!propertyValue) return xmp

  const descriptionPattern = /<rdf:Description(?:\s[^>]*)?>/i

  if (!descriptionPattern.test(xmp)) {
    return xmp
  }

  let updated = xmp.replace(descriptionPattern, (description) => `${description}${propertyValue}`)

  if (!/xmlns:dc\s*=/.test(updated)) {
    updated = updated.replace(
      /<rdf:Description/i,
      '<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"',
    )
  }

  return updated
}

function updateXmp(existingXmp, title, language) {
  if (!existingXmp) {
    return createXmp(title, language)
  }

  const titleProperty = `
      <dc:title>
        <rdf:Alt>
          <rdf:li xml:lang="x-default">${escapeXml(title)}</rdf:li>
        </rdf:Alt>
      </dc:title>`

  const languageProperty = language
    ? `
      <dc:language>
        <rdf:Bag>
          <rdf:li>${escapeXml(language)}</rdf:li>
        </rdf:Bag>
      </dc:language>`
    : ''

  let updated = updateXmpProperty(existingXmp, 'title', titleProperty)
  updated = updateXmpProperty(updated, 'language', languageProperty)

  return updated
}

function writeXmp(doc, xmp) {
  const stream = doc.context.flateStream(xmp, {
    Type: PDFName.of('Metadata'),
    Subtype: PDFName.of('XML'),
  })

  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(stream))
}

export async function readPdfMetadata(file) {
  const doc = await loadDoc(file)

  const languageRef = doc.catalog.get(PDFName.of('Lang'))
  let language = ''

  if (languageRef) {
    try {
      language = doc.context.lookup(languageRef).decodeText()
    } catch {
      language = ''
    }
  }

  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    language,
  }
}

export async function writePdfMetadata(file, meta, onProgress) {
  onProgress?.(0.1, 'Loading PDF…')

  const doc = await loadDoc(file)

  onProgress?.(0.5, 'Writing metadata…')

  const title = meta.title || ''
  const language = (meta.language || '').trim()

  doc.setTitle(title)
  doc.setAuthor(meta.author || '')
  doc.setSubject(meta.subject || '')

  const rawKeywords = (meta.keywords || '').trim()

  doc.setKeywords(
    rawKeywords
      .split(rawKeywords.includes(',') ? ',' : /\s+/)
      .map((keyword) => keyword.trim())
      .filter(Boolean),
  )

  doc.setCreator(meta.creator || '')
  doc.setProducer(meta.producer || '')

  // An empty language clears the previous document language.
  doc.setLanguage(language)

  // Ask PDF viewers to display the document title.
  doc.catalog.getOrCreateViewerPreferences().setDisplayDocTitle(Boolean(title))

  // Keep the XMP title and language in sync with the PDF catalog.
  const existingXmp = readExistingXmp(doc)
  const updatedXmp = updateXmp(existingXmp, title, language)

  writeXmp(doc, updatedXmp)

  onProgress?.(0.8, 'Saving…')

  const bytes = await doc.save()

  return new Blob([bytes], { type: 'application/pdf' })
}
