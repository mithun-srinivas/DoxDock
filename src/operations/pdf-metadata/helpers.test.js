import { describe, it, expect } from 'vitest'
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib'

import { readPdfMetadata, writePdfMetadata } from './helpers'

async function createPdf() {
  const doc = await PDFDocument.create()
  doc.addPage()
  const bytes = await doc.save()
  return new Blob([bytes], { type: 'application/pdf' })
}

async function createPdfWithXmp(xmp) {
  const doc = await PDFDocument.create()
  doc.addPage()

  const metadataStream = doc.context.flateStream(xmp, {
    Type: PDFName.of('Metadata'),
    Subtype: PDFName.of('XML'),
  })

  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(metadataStream))

  const bytes = await doc.save()
  return new Blob([bytes], { type: 'application/pdf' })
}

async function readXmp(file) {
  const bytes = await file.arrayBuffer()
  const doc = await PDFDocument.load(bytes)

  const metadataRef = doc.catalog.get(PDFName.of('Metadata'))
  if (!metadataRef) return ''

  const stream = doc.context.lookup(metadataRef, PDFRawStream)

  return new TextDecoder().decode(decodePDFRawStream(stream).decode())
}

describe('PDF metadata helpers', () => {
  it('writes and reads document metadata', async () => {
    const input = await createPdf()

    const output = await writePdfMetadata(input, {
      title: 'Accessible Document',
      author: 'Rohit',
      subject: 'Accessibility test',
      keywords: 'PDF, accessibility',
      creator: 'DoxDock',
      producer: 'DoxDock',
    })

    const result = await readPdfMetadata(output)

    expect(result.title).toBe('Accessible Document')
    expect(result.author).toBe('Rohit')
    expect(result.subject).toBe('Accessibility test')
    expect(result.keywords).toContain('PDF')
    expect(result.creator).toBe('DoxDock')
  })

  it('does not claim PDF/UA compliance without full tagging', async () => {
    const input = await createPdf()

    const output = await writePdfMetadata(input, {
      title: 'Accessibility test',
      language: 'en-IN',
    })

    const bytes = await output.arrayBuffer()
    const doc = await PDFDocument.load(bytes)

    expect(doc.catalog.get(PDFName.of('StructTreeRoot'))).toBeUndefined()
    expect(doc.catalog.get(PDFName.of('MarkInfo'))).toBeUndefined()

    const xmp = await readXmp(output)
    expect(xmp).not.toContain('pdfuaid:part')
  })

  it('writes the document language and display title preference', async () => {
    const input = await createPdf()

    const output = await writePdfMetadata(input, {
      title: 'Accessible Document',
      language: 'en-IN',
    })

    const bytes = await output.arrayBuffer()
    const doc = await PDFDocument.load(bytes)

    const language = doc.catalog.lookup(PDFName.of('Lang'))
    expect(language.decodeText()).toBe('en-IN')

    const preferences = doc.catalog.getOrCreateViewerPreferences()
    expect(preferences.getDisplayDocTitle()).toBe(true)
  })

  it('writes the document title into XMP metadata', async () => {
    const input = await createPdf()

    const output = await writePdfMetadata(input, {
      title: 'Accessible Document',
    })

    const xmp = await readXmp(output)

    expect(xmp).toContain('dc:title')
    expect(xmp).toContain('Accessible Document')
  })

  it('preserves existing XMP metadata when updating the title', async () => {
    const existingXmp = `<?xpacket begin=""?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description
      xmlns:dc="http://purl.org/dc/elements/1.1/"
      xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
      <dc:title>
        <rdf:Alt>
          <rdf:li xml:lang="x-default">Old title</rdf:li>
        </rdf:Alt>
      </dc:title>
      <pdf:Keywords>original keywords</pdf:Keywords>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`

    const input = await createPdfWithXmp(existingXmp)

    const output = await writePdfMetadata(input, {
      title: 'Updated title',
    })

    const xmp = await readXmp(output)

    expect(xmp).toContain('Updated title')
    expect(xmp).not.toContain('Old title')
    expect(xmp).toContain('original keywords')
  })

  it('writes the document language into XMP metadata', async () => {
    const input = await createPdf()

    const output = await writePdfMetadata(input, {
      title: 'Accessible Document',
      language: 'en-IN',
    })

    const xmp = await readXmp(output)

    expect(xmp).toContain('dc:language')
    expect(xmp).toContain('en-IN')
  })
})
