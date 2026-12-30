
import { loadPdf, pdfjsLib } from '../../lib/pdfjs.js'

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char])
}

function formatNumber(value) {
  return Number(value.toFixed(2))
}

/**
 * Extract individual image XObjects from a PDF page.
 */
async function extractImages(page, operatorList) {
  const imageIds = new Set()

  operatorList.fnArray.forEach((fn, index) => {
    if (
      fn === pdfjsLib.OPS.paintImageXObject ||
      fn === pdfjsLib.OPS.paintImageXObjectRepeat
    ) {
      const [objectId] = operatorList.argsArray[index]

      if (typeof objectId === 'string') {
        imageIds.add(objectId)
      }
    }
  })

  const extractedImages = []

  for (const objectId of imageIds) {
    try {
      const imageData = await new Promise((resolve, reject) => {
        page.objs.get(objectId, resolve, reject)
      })

      const bitmap = imageData?.bitmap

      if (!bitmap) {
        console.warn('Image bitmap unavailable:', objectId)
        continue
      }

      const width = imageData.width || bitmap.width
      const height = imageData.height || bitmap.height

      if (!width || !height) {
        console.warn('Invalid image dimensions:', objectId)
        continue
      }

      const imageCanvas = document.createElement('canvas')
      imageCanvas.width = width
      imageCanvas.height = height

      const imageContext = imageCanvas.getContext('2d')

      if (!imageContext) {
        throw new Error('Could not create image canvas.')
      }

      imageContext.drawImage(bitmap, 0, 0, width, height)

      const imageUrl = imageCanvas.toDataURL('image/png')

      extractedImages.push({
        objectId,
        imageUrl,
        width,
        height,
      })

      imageCanvas.width = 0
      imageCanvas.height = 0
    } catch (error) {
      console.error('Image extraction failed:', objectId, error)
    }
  }

  return extractedImages
}

/**
 * Recognize quarterly summary tables in extracted PDF text.
 */
function renderSemanticText(text) {
  const lines = text.split('\n').map((line) => line.trim())
  const output = []
  let paragraphLines = []

  const flushParagraph = () => {
    if (!paragraphLines.length) return

    output.push(
      `<p>${escapeHtml(paragraphLines.join('\n')).replace(/\n/g, '<br>')}</p>`,
    )

    paragraphLines = []
  }

  const headerPattern = /^Quarter\s+Visitors\s+Change$/i
  const rowPattern = /^(Q[1-4])\s+([\d,]+)\s+(—|–|-|[+-]?\s*\d+(?:\.\d+)?%)$/i

  let index = 0

  while (index < lines.length) {
    const line = lines[index]

    if (!line) {
      flushParagraph()
      index++
      continue
    }

    if (headerPattern.test(line)) {
      const rows = []
      let nextIndex = index + 1

      while (nextIndex < lines.length) {
        if (!lines[nextIndex]) {
          nextIndex++
          continue
        }

        const match = lines[nextIndex].match(rowPattern)

        if (!match) break

        rows.push({
          quarter: match[1],
          visitors: match[2],
          change: match[3],
        })

        nextIndex++
      }

      if (rows.length > 0) {
        flushParagraph()

        const tableRows = rows.map((row) => `
          <tr>
            <td>${escapeHtml(row.quarter)}</td>
            <td>${escapeHtml(row.visitors)}</td>
            <td>${escapeHtml(row.change)}</td>
          </tr>
        `).join('\n')

        output.push(`
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Quarter</th>
                <th scope="col">Visitors</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows}
            </tbody>
          </table>
        `)

        index = nextIndex
        continue
      }
    }

    paragraphLines.push(line)
    index++
  }

  flushParagraph()

  return output.join('\n')
}

function buildSemanticPage(items, pageNumber, imageUrl, extractedImages) {
  let lastY = null
  let text = ''

  for (const item of items) {
    if (!('str' in item) || !item.str) continue

    const y = item.transform[5]

    if (lastY !== null && Math.abs(y - lastY) > 2) {
      text += Math.abs(y - lastY) > item.height * 1.6 ? '\n\n' : '\n'
    } else if (text && !text.endsWith(' ') && !text.endsWith('\n')) {
      text += item.str.startsWith(' ') ? '' : ' '
    }

    text += item.str
    lastY = y
  }

  const body = renderSemanticText(text.trim())

  const imagesHtml = extractedImages.length
    ? `
      <section class="extracted-images">
        <h3>Extracted images</h3>
        <div class="image-gallery">
          ${extractedImages.map((image, index) => `
            <figure>
              <img
                src="${image.imageUrl}"
                alt="Extracted image ${index + 1} from page ${pageNumber}"
              />
              <figcaption>
                Image ${index + 1} (${image.width} × ${image.height})
              </figcaption>
            </figure>
          `).join('\n')}
        </div>
      </section>
    `
    : ''

  return `
    <article class="page">
      <h2>Page ${pageNumber}</h2>

      <div class="page-text">
        ${body || '<p>No extractable text found.</p>'}
      </div>

      ${imagesHtml}

      <details class="page-preview">
        <summary>View original page appearance</summary>
        <img
          src="${imageUrl}"
          alt="Original appearance of PDF page ${pageNumber}"
        />
      </details>
    </article>
  `
}

function buildPositionedPage(items, pageNumber, viewport, imageUrl) {
  const spans = []

  for (const item of items) {
    if (!('str' in item) || !item.str) continue

    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform)
    const fontHeight = Math.hypot(tx[2], tx[3])
    const angle = Math.atan2(tx[1], tx[0])

    spans.push(`
      <span class="pdf-text"
        style="
          left:${formatNumber(tx[4])}px;
          top:${formatNumber(tx[5] - fontHeight)}px;
          font-size:${formatNumber(fontHeight)}px;
          transform:rotate(${formatNumber(angle)}rad);
        ">${escapeHtml(item.str)}</span>
    `)
  }

    return `
    <div class="positioned-page-container">
      <section class="positioned-page" aria-label="PDF page ${pageNumber}" style="width:${viewport.width}px;height:${viewport.height}px">
        <img class="page-background" src="${imageUrl}" alt="PDF page ${pageNumber}" />
        <div class="text-layer">${spans.join('')}</div>
      </section>
    </div>
  `
}

function buildDocument(pages, layout, title) {
  const content = pages.join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>

<style>
* {
  box-sizing: border-box;
}

body {
  margin: 0;
  padding: 24px;
  background: #f1f5f9;
  color: #1e293b;
  font-family: Arial, Helvetica, sans-serif;
}

.document {
  max-width: 960px;
  margin: auto;
}

.page {
  background: white;
  padding: 40px;
  margin: 0 auto 24px;
  box-shadow: 0 2px 8px #0001;
  overflow-wrap: anywhere;
}

.page h2 {
  color: #64748b;
  font-size: 12px;
  font-weight: normal;
  margin-bottom: 24px;
}

.page-text {
  line-height: 1.6;
  white-space: normal;
}

/* Semantic table styling */
.data-table {
  width: 100%;
  border-collapse: collapse;
  margin: 24px 0;
  font-size: 14px;
  text-align: left;
}

.data-table th,
.data-table td {
  border: 1px solid #cbd5e1;
  padding: 12px 16px;
}

.data-table th {
  background: #e2e8f0;
  color: #1e293b;
  font-weight: 600;
}

.data-table tbody tr:nth-child(even) {
  background: #f8fafc;
}

.data-table tbody tr:hover {
  background: #f1f5f9;
}

.extracted-images {
  margin-top: 28px;
}

.extracted-images h3 {
  font-size: 18px;
}

.image-gallery {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 20px;
}

.image-gallery figure {
  margin: 0;
}

.image-gallery img {
  display: block;
  width: 100%;
  height: auto;
  object-fit: contain;
}

.image-gallery figcaption {
  margin-top: 8px;
  color: #64748b;
  font-size: 12px;
}

.page-preview {
  margin-top: 24px;
}

.page-preview img {
  display: block;
  max-width: 100%;
  height: auto;
  margin-top: 16px;
}

.positioned-page-container {
  max-width: 100%;
  overflow-x: auto;
  margin: 0 auto 24px;
}

.positioned-page {
  position: relative;
  background: white;
  margin: 0 auto 24px;
  overflow: hidden;
  box-shadow: 0 2px 8px #0001;
}

.page-background {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.text-layer {
  position: absolute;
  inset: 0;
}

.pdf-text {
  position: absolute;
  white-space: pre;
  transform-origin: left bottom;
  color: transparent;
  user-select: text;
}

${layout === 'semantic' ? `
@media (max-width: 600px) {
  body { padding: 10px; }
  .page { padding: 20px; }

  .data-table th,
  .data-table td {
    padding: 8px;
    font-size: 12px;
  }
}
` : `'}
@media (max-width: 600px) {
  .positioned-page {
    transform-origin: top left;
    max-width: 100%;
  }
}
`}
</style>
</head>

<body>
<main class="document">
${content}
</main>
</body>
</html>`
}

/**
 * Convert a PDF into a standalone HTML document.
 *
 * @param {File} file
 * @param {{layout?: 'semantic'|'positioned', scale?: number}} options
 * @param {(value:number,message:string)=>void} onProgress
 * @returns {Promise<Blob>}
 */
export async function pdfToHtml(file, options = {}, onProgress) {
  const { layout = 'semantic', scale = 1.5 } = options

  if (!['semantic', 'positioned'].includes(layout)) {
    throw new Error('Unsupported HTML layout.')
  }

  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error('Scale must be a positive number.')
  }

  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await loadPdf(data)
  const pages = []

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(
        (i - 1) / pdf.numPages,
        `Converting page ${i} of ${pdf.numPages}…`,
      )

      let page
      let canvas

      try {
        page = await pdf.getPage(i)
        const operatorList = await page.getOperatorList()
        const content = await page.getTextContent()
        const viewport = page.getViewport({ scale })

        canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)

        const context = canvas.getContext('2d')

        if (!context) {
          throw new Error('Could not create a canvas for PDF rendering.')
        }

        await page.render({
          canvasContext: context,
          viewport,
        }).promise

        const extractedImages = await extractImages(page, operatorList)
        const imageUrl = canvas.toDataURL('image/png')

        pages.push(
          layout === 'semantic'
            ? buildSemanticPage(content.items, i, imageUrl, extractedImages)
            : buildPositionedPage(content.items, i, viewport, imageUrl),
        )
      } finally {
        if (canvas) {
          canvas.width = 0
          canvas.height = 0
        }

        page?.cleanup?.()
      }
    }

    if (!pages.length) {
      throw new Error('This PDF does not contain any pages.')
    }

    onProgress?.(0.95, 'Building standalone HTML…')

    const html = buildDocument(
      pages,
      layout,
      file.name.replace(/\.pdf$/i, ''),
    )

    onProgress?.(1, 'Done')

    return new Blob([html], {
      type: 'text/html;charset=utf-8',
    })
  } finally {
  await pdf.cleanup?.()
  }
}