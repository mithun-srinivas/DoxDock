import { strToU8, zipSync } from 'fflate'

const EPUB_MIMETYPE = 'application/epub+zip'
const XHTML_NS = 'http://www.w3.org/1999/xhtml'
const EPUB_NS = 'http://www.idpf.org/2007/ops'

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif'])

function escapeXml(value) {
  return Array.from(String(value ?? ''))
    .filter((character) => {
      const codePoint = character.codePointAt(0)

      return (
        codePoint === 0x09 ||
        codePoint === 0x0a ||
        codePoint === 0x0d ||
        (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
        (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
        (codePoint >= 0x10000 && codePoint <= 0x10ffff)
      )
    })
    .join('')
    .replace(
      /[&<>"']/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&apos;',
        })[character],
    )
}

function escapeText(value) {
  return escapeXml(value).replace(/\r\n?/g, '\n').replace(/\n/g, '<br />')
}

function createIdentifier() {
  const crypto = globalThis.crypto

  if (typeof crypto?.randomUUID === 'function') {
    return `urn:uuid:${crypto.randomUUID()}`
  }

  if (typeof crypto?.getRandomValues !== 'function') {
    throw new Error('Secure random number generation is unavailable.')
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`

  return `urn:uuid:${uuid}`
}

function createTimestamp(value) {
  const date = value ? new Date(value) : new Date()

  if (Number.isNaN(date.getTime())) {
    throw new Error('The EPUB modification date is invalid.')
  }

  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

async function toBytes(data) {
  if (data instanceof Uint8Array) {
    return new Uint8Array(data)
  }

  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data)
  }

  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  }

  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return new Uint8Array(await data.arrayBuffer())
  }

  throw new Error('An EPUB image must contain binary data.')
}

function validateAssetPath(path) {
  return (
    typeof path === 'string' &&
    /^images\/[A-Za-z0-9._-]+$/.test(path) &&
    path !== 'images/.' &&
    path !== 'images/..'
  )
}

function renderBlock(block, assetPaths) {
  if (!block || typeof block !== 'object') {
    throw new Error('An EPUB chapter contains an invalid content block.')
  }

  switch (block.type) {
    case 'paragraph':
      return `<p>${escapeText(block.text)}</p>`

    case 'heading': {
      const level = Math.min(6, Math.max(2, Number(block.level) || 2))
      return `<h${level}>${escapeText(block.text)}</h${level}>`
    }

    case 'list': {
      if (!Array.isArray(block.items) || block.items.length === 0) {
        return ''
      }

      const tag = block.ordered ? 'ol' : 'ul'
      const items = block.items.map((item) => `<li>${escapeText(item)}</li>`).join('')

      return `<${tag}>${items}</${tag}>`
    }

    case 'image': {
      if (!assetPaths.has(block.src)) {
        throw new Error(`The EPUB references a missing image: ${block.src}`)
      }

      return `<figure><img src="../${escapeXml(block.src)}" alt="${escapeXml(block.alt || '')}" /></figure>`
    }

    default:
      throw new Error(`Unsupported EPUB content block: ${block.type}`)
  }
}

function renderChapter(chapter, index, assetPaths, cssPath, language) {
  const title = chapter.title?.trim() || `Chapter ${index + 1}`
  const blocks = Array.isArray(chapter.blocks) ? chapter.blocks : []

  const content = blocks
    .map((block) => renderBlock(block, assetPaths))
    .filter(Boolean)
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="${XHTML_NS}" xmlns:epub="${EPUB_NS}" xml:lang="${escapeXml(language)}" lang="${escapeXml(language)}">
<head>
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="../${cssPath}" />
</head>
<body>
  <section epub:type="chapter" id="chapter-${index + 1}">
    <h1>${escapeXml(title)}</h1>
    ${content}
  </section>
</body>
</html>`
}

/**
 * Builds a reflowable EPUB 3 file.
 *
 * Input:
 * {
 *   metadata: { title, creator, language, identifier, modified },
 *   chapters: [{ title, blocks: [{ type, ... }] }],
 *   assets: [{ path: 'images/image-1.png', mediaType: 'image/png', data }]
 * }
 *
 * Supported blocks: paragraph, heading, list, image.
 */
export async function buildEpub({ metadata = {}, chapters = [], assets = [] } = {}) {
  if (!Array.isArray(chapters) || chapters.length === 0) {
    throw new Error('Add at least one chapter before creating the EPUB.')
  }

  if (!Array.isArray(assets)) {
    throw new Error('EPUB assets must be provided as an array.')
  }

  const title = String(metadata.title ?? '').trim() || 'Untitled'
  const language = String(metadata.language || 'en').trim()
  const identifier = String(metadata.identifier ?? '').trim() || createIdentifier()
  const modified = createTimestamp(metadata.modified)

  if (!language || !identifier) {
    throw new Error('EPUB language and identifier cannot be empty.')
  }

  const seenPaths = new Set()
  const preparedAssets = []

  for (const asset of assets) {
    if (!asset || !validateAssetPath(asset.path)) {
      throw new Error('Invalid EPUB image path. Use a filename inside images/.')
    }

    if (!IMAGE_TYPES.has(asset.mediaType)) {
      throw new Error(`Unsupported EPUB image type: ${asset.mediaType}`)
    }

    if (seenPaths.has(asset.path)) {
      throw new Error(`Duplicate EPUB asset path: ${asset.path}`)
    }

    seenPaths.add(asset.path)

    preparedAssets.push({
      ...asset,
      data: await toBytes(asset.data),
    })
  }

  const assetPaths = new Set(seenPaths)
  const cssPath = 'styles/book.css'

  const stylesheet = `
body {
  margin: 5%;
  line-height: 1.6;
  font-family: serif;
}
h1, h2, h3, h4, h5, h6 {
  line-height: 1.25;
  page-break-after: avoid;
}
p {
  orphans: 2;
  widows: 2;
}
figure {
  margin: 1.5em 0;
  text-align: center;
}
img {
  max-width: 100%;
  max-height: 85vh;
  height: auto;
  object-fit: contain;
}
`

  const entries = {}
  const manifest = []
  const spine = []
  const navItems = []

  // EPUB requires this exact file to be the first ZIP entry,
  // with no compression.
  entries.mimetype = [strToU8(EPUB_MIMETYPE), { level: 0 }]

  entries['META-INF/container.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>`,
  )

  entries[`OEBPS/${cssPath}`] = strToU8(stylesheet)

  manifest.push(
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />',
    `<item id="css" href="${cssPath}" media-type="text/css" />`,
  )

  for (let index = 0; index < chapters.length; index += 1) {
    const chapter = chapters[index]
    const filename = `text/chapter-${String(index + 1).padStart(3, '0')}.xhtml`
    const chapterTitle = chapter.title?.trim() || `Chapter ${index + 1}`

    entries[`OEBPS/${filename}`] = strToU8(renderChapter(chapter, index, assetPaths, cssPath, language))

    manifest.push(`<item id="chapter-${index + 1}" href="${filename}" media-type="application/xhtml+xml" />`)

    spine.push(`<itemref idref="chapter-${index + 1}" />`)
    navItems.push(`<li><a href="${filename}">${escapeXml(chapterTitle)}</a></li>`)
  }

  for (let index = 0; index < preparedAssets.length; index += 1) {
    const asset = preparedAssets[index]
    const id = `image-${index + 1}`

    entries[`OEBPS/${asset.path}`] = [asset.data, { level: 0 }]

    manifest.push(
      `<item id="${id}" href="${escapeXml(asset.path)}" media-type="${escapeXml(asset.mediaType)}" />`,
    )
  }

  entries['OEBPS/nav.xhtml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="${XHTML_NS}" xmlns:epub="${EPUB_NS}" xml:lang="${escapeXml(language)}" lang="${escapeXml(language)}">
<head><title>Table of Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>${navItems.join('\n')}</ol>
  </nav>
</body>
</html>`,
  )

  const creatorName = String(metadata.creator ?? '').trim()
  const creator = creatorName ? `<dc:creator>${escapeXml(creatorName)}</dc:creator>` : ''

  entries['OEBPS/package.opf'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="${escapeXml(language)}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${escapeXml(identifier)}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:language>${escapeXml(language)}</dc:language>
    ${creator}
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>${manifest.join('\n    ')}</manifest>
  <spine>${spine.join('\n    ')}</spine>
</package>`,
  )

  const archive = zipSync(entries, { level: 6 })

  return new Blob([archive], { type: 'application/epub+zip' })
}
