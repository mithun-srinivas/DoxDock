import { describe, expect, it, vi } from 'vitest'
import { unzipSync } from 'fflate'
import { buildEpub } from './epub.js'

const decoder = new TextDecoder()

async function getArchive(options) {
  const blob = await buildEpub(options)
  const bytes = new Uint8Array(await blob.arrayBuffer())

  return {
    blob,
    bytes,
    files: unzipSync(bytes),
  }
}

describe('buildEpub', () => {
  it('creates an EPUB with the correct MIME type', async () => {
    const { blob } = await getArchive({
      chapters: [{ title: 'Introduction', blocks: [] }],
    })

    expect(blob.type).toBe('application/epub+zip')
  })

  it('puts the uncompressed mimetype entry first in the ZIP archive', async () => {
    const { bytes } = await getArchive({
      chapters: [{ title: 'Introduction', blocks: [] }],
    })

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const filenameLength = view.getUint16(26, true)
    const extraLength = view.getUint16(28, true)
    const filename = decoder.decode(bytes.subarray(30, 30 + filenameLength))
    const contentStart = 30 + filenameLength + extraLength

    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint16(8, true)).toBe(0)
    expect(filename).toBe('mimetype')
    expect(decoder.decode(bytes.subarray(contentStart, contentStart + 20))).toBe('application/epub+zip')
  })

  it('creates the EPUB 3 container and package documents', async () => {
    const { files } = await getArchive({
      metadata: {
        title: 'Test Book',
        creator: 'Test Author',
        language: 'en',
        identifier: 'urn:test:book',
        modified: '2026-12-24T00:00:00Z',
      },
      chapters: [{ title: 'Introduction', blocks: [] }],
    })

    expect(files['META-INF/container.xml']).toBeDefined()

    const opf = decoder.decode(files['OEBPS/package.opf'])

    expect(opf).toContain('version="3.0"')
    expect(opf).toContain('<dc:title>Test Book</dc:title>')
    expect(opf).toContain('<dc:creator>Test Author</dc:creator>')
    expect(opf).toContain('<dc:identifier id="pub-id">urn:test:book</dc:identifier>')
    expect(opf).toContain('properties="nav"')
  })

  it('uses a fallback title and omits a whitespace-only creator', async () => {
    const { files } = await getArchive({
      metadata: {
        title: '   ',
        creator: '   ',
      },
      chapters: [{ title: 'Introduction', blocks: [] }],
    })

    const opf = decoder.decode(files['OEBPS/package.opf'])

    expect(opf).toContain('<dc:title>Untitled</dc:title>')
    expect(opf).not.toContain('<dc:creator>')
  })

  it('removes XML 1.0 forbidden characters from text and metadata', async () => {
    const { files } = await getArchive({
      metadata: { title: 'Research\u0001\uD800📚Book' },
      chapters: [
        {
          title: 'Introduction',
          blocks: [{ type: 'paragraph', text: 'Safe\u0002\uDFFF📘 text' }],
        },
      ],
    })

    const opf = decoder.decode(files['OEBPS/package.opf'])
    const chapter = decoder.decode(files['OEBPS/text/chapter-001.xhtml'])

    expect(opf).toContain('<dc:title>Research📚Book</dc:title>')
    expect(chapter).toContain('<p>Safe📘 text</p>')
    expect(opf).not.toContain('\u0001')
    expect(chapter).not.toContain('\u0002')
  })

  it('preserves chapter order in the manifest and spine', async () => {
    const { files } = await getArchive({
      chapters: [
        { title: 'First Chapter', blocks: [] },
        { title: 'Second Chapter', blocks: [] },
      ],
    })

    const opf = decoder.decode(files['OEBPS/package.opf'])
    const first = opf.indexOf('idref="chapter-1"')
    const second = opf.indexOf('idref="chapter-2"')

    expect(first).toBeGreaterThan(-1)
    expect(second).toBeGreaterThan(first)
    expect(files['OEBPS/text/chapter-001.xhtml']).toBeDefined()
    expect(files['OEBPS/text/chapter-002.xhtml']).toBeDefined()

    const nav = decoder.decode(files['OEBPS/nav.xhtml'])
    expect(nav.indexOf('First Chapter')).toBeLessThan(nav.indexOf('Second Chapter'))
  })

  it('escapes text and metadata before writing XHTML and OPF', async () => {
    const { files } = await getArchive({
      metadata: { title: 'Research & Development' },
      chapters: [
        {
          title: 'A < B',
          blocks: [{ type: 'paragraph', text: 'Tom & Jerry <3' }],
        },
      ],
    })

    const chapter = decoder.decode(files['OEBPS/text/chapter-001.xhtml'])
    const opf = decoder.decode(files['OEBPS/package.opf'])

    expect(chapter).toContain('A &lt; B')
    expect(chapter).toContain('Tom &amp; Jerry &lt;3')
    expect(opf).toContain('Research &amp; Development')
  })

  it('renders paragraphs, headings, and lists', async () => {
    const { files } = await getArchive({
      chapters: [
        {
          title: 'Content',
          blocks: [
            { type: 'heading', level: 2, text: 'A section' },
            { type: 'paragraph', text: 'A paragraph.' },
            { type: 'list', items: ['One', 'Two'] },
            { type: 'list', ordered: true, items: ['First', 'Second'] },
          ],
        },
      ],
    })

    const chapter = decoder.decode(files['OEBPS/text/chapter-001.xhtml'])

    expect(chapter).toContain('<h2>A section</h2>')
    expect(chapter).toContain('<p>A paragraph.</p>')
    expect(chapter).toContain('<ul><li>One</li><li>Two</li></ul>')
    expect(chapter).toContain('<ol><li>First</li><li>Second</li></ol>')
  })

  it('includes image assets and references them from chapters', async () => {
    const { files } = await getArchive({
      chapters: [
        {
          title: 'Images',
          blocks: [
            {
              type: 'image',
              src: 'images/cover.png',
              alt: 'Book cover',
            },
          ],
        },
      ],
      assets: [
        {
          path: 'images/cover.png',
          mediaType: 'image/png',
          data: new Uint8Array([1, 2, 3]),
        },
      ],
    })

    const chapter = decoder.decode(files['OEBPS/text/chapter-001.xhtml'])
    const opf = decoder.decode(files['OEBPS/package.opf'])

    expect(files['OEBPS/images/cover.png']).toBeDefined()
    expect(chapter).toContain('../images/cover.png')
    expect(chapter).toContain('alt="Book cover"')
    expect(opf).toContain('media-type="image/png"')
  })

  it('rejects image references without matching assets', async () => {
    await expect(
      buildEpub({
        chapters: [
          {
            title: 'Missing image',
            blocks: [{ type: 'image', src: 'images/missing.png' }],
          },
        ],
      }),
    ).rejects.toThrow('references a missing image')
  })

  it('rejects unsupported image formats', async () => {
    await expect(
      buildEpub({
        chapters: [{ title: 'Images', blocks: [] }],
        assets: [
          {
            path: 'images/photo.webp',
            mediaType: 'image/webp',
            data: new Uint8Array([1]),
          },
        ],
      }),
    ).rejects.toThrow('Unsupported EPUB image type')
  })

  it.each(['images/.', 'images/..'])('rejects unsafe image paths: %s', async (imagePath) => {
    await expect(
      buildEpub({
        chapters: [{ title: 'Images', blocks: [] }],
        assets: [
          {
            path: imagePath,
            mediaType: 'image/png',
            data: new Uint8Array([1]),
          },
        ],
      }),
    ).rejects.toThrow('Invalid EPUB image path')
  })

  it('generates an identifier when the supplied identifier is whitespace-only', async () => {
    const { files } = await getArchive({
      metadata: { identifier: '   ' },
      chapters: [{ title: 'Introduction', blocks: [] }],
    })

    const opf = decoder.decode(files['OEBPS/package.opf'])

    expect(opf).toMatch(/<dc:identifier id="pub-id">urn:uuid:[^<]+<\/dc:identifier>/)
  })

  it('generates a UUID v4 using cryptographically secure random values', async () => {
    const getRandomValues = vi.fn((bytes) => {
      bytes.fill(0)
      return bytes
    })

    vi.stubGlobal('crypto', { getRandomValues })

    try {
      const { files } = await getArchive({
        chapters: [{ title: 'Introduction', blocks: [] }],
      })

      const opf = decoder.decode(files['OEBPS/package.opf'])

      expect(opf).toContain(
        '<dc:identifier id="pub-id">urn:uuid:00000000-0000-4000-8000-000000000000</dc:identifier>',
      )
      expect(getRandomValues).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('rejects identifier generation when secure randomness is unavailable', async () => {
    vi.stubGlobal('crypto', {})

    try {
      await expect(
        buildEpub({
          chapters: [{ title: 'Introduction', blocks: [] }],
        }),
      ).rejects.toThrow('Secure random number generation is unavailable.')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('rejects an empty chapter list', async () => {
    await expect(buildEpub({ chapters: [] })).rejects.toThrow('at least one chapter')
  })
})
