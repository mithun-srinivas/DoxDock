import { loadPdf, pdfjsLib } from '../../lib/pdfjs.js'
import { buildEpub } from './epub.js'

const MAX_IMAGES = 40
const MAX_IMAGE_DIMENSION = 2400
const MAX_IMAGE_PIXELS = 16_000_000
const PAGES_PER_CHAPTER = 10

function cleanText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

function getFontSize(item) {
  return Math.hypot(item.transform?.[2] || 0, item.transform?.[3] || 0)
}

function groupTextLines(items) {
  const lines = []

  for (const item of items) {
    if (!item || typeof item.str !== 'string' || !item.str.trim()) continue

    const x = Number(item.transform?.[4]) || 0
    const y = Number(item.transform?.[5]) || 0
    const size = getFontSize(item)
    const previous = lines[lines.length - 1]

    if (previous && Math.abs(previous.y - y) <= Math.max(2, size * 0.3)) {
      previous.items.push(item)
      previous.size = Math.max(previous.size, size)
      previous.x = Math.min(previous.x, x)
    } else {
      lines.push({ y, x, size, items: [item] })
    }
  }

  return lines
    .map((line) => {
      line.items.sort((a, b) => (a.transform?.[4] || 0) - (b.transform?.[4] || 0))

      let text = ''
      for (const item of line.items) {
        const value = item.str.trim()
        if (!value) continue

        if (text && !text.endsWith(' ') && !value.startsWith(' ')) {
          text += ' '
        }
        text += value
      }

      return {
        text: cleanText(text),
        y: line.y,
        size: line.size,
        x: line.x,
      }
    })
    .filter((line) => line.text)
}

function linesToBlocks(lines) {
  if (!lines.length) return []

  const sizes = lines.map((line) => line.size).filter((size) => size > 0)
  const bodySize = sizes.length ? [...sizes].sort((a, b) => a - b)[Math.floor(sizes.length / 2)] : 12

  const blocks = []
  let paragraph = []
  let previousY = null

  const flushParagraph = () => {
    if (!paragraph.length) return

    blocks.push({
      type: 'paragraph',
      text: paragraph.join(' '),
    })
    paragraph = []
  }

  for (const line of lines) {
    const gap = previousY === null ? 0 : Math.abs(previousY - line.y)
    const isHeading = line.size >= bodySize * 1.35 && line.text.length < 180

    if (isHeading) {
      flushParagraph()
      const level = line.size >= bodySize * 1.8 ? 2 : 3
      blocks.push({ type: 'heading', level, text: line.text })
    } else {
      if (gap > bodySize * 1.8) flushParagraph()
      paragraph.push(line.text)
    }

    previousY = line.y
  }

  flushParagraph()
  return blocks
}

function getImageObject(page, id) {
  return new Promise((resolve, reject) => {
    try {
      page.objs.get(id, resolve, reject)
    } catch (error) {
      reject(error)
    }
  })
}

async function encodeImage(imageData) {
  if (typeof document === 'undefined' || !imageData) return null

  const width = Number(imageData.width)
  const height = Number(imageData.height)

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    return null
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d')
  if (!context) return null

  try {
    if (imageData.bitmap) {
      context.drawImage(imageData.bitmap, 0, 0, width, height)
    } else if (imageData.data) {
      const source = imageData.data
      const pixels = context.createImageData(width, height)
      const destination = pixels.data

      if (imageData.kind === pdfjsLib.ImageKind.RGBA_32BPP) {
        if (source.length < width * height * 4) return null
        destination.set(source.subarray(0, width * height * 4))
      } else if (imageData.kind === pdfjsLib.ImageKind.RGB_24BPP) {
        if (source.length < width * height * 3) return null

        for (let src = 0, dest = 0; dest < destination.length; src += 3, dest += 4) {
          destination[dest] = source[src]
          destination[dest + 1] = source[src + 1]
          destination[dest + 2] = source[src + 2]
          destination[dest + 3] = 255
        }
      } else if (imageData.kind === pdfjsLib.ImageKind.GRAYSCALE_1BPP) {
        if (source.length < Math.ceil((width * height) / 8)) return null

        for (let pixel = 0; pixel < width * height; pixel += 1) {
          const bit = (source[pixel >> 3] >> (7 - (pixel & 7))) & 1
          const value = bit ? 255 : 0
          const dest = pixel * 4
          destination[dest] = value
          destination[dest + 1] = value
          destination[dest + 2] = value
          destination[dest + 3] = 255
        }
      } else {
        return null
      }

      context.putImageData(pixels, 0, 0)
    } else {
      return null
    }

    return await new Promise((resolve) => {
      canvas.toBlob(resolve, 'image/png')
    })
  } catch {
    return null
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

async function extractPageImages(page, assets, assetById) {
  const blocks = []
  if (assets.length >= MAX_IMAGES) return blocks

  try {
    const operators = await page.getOperatorList()

    for (let index = 0; index < operators.fnArray.length; index += 1) {
      if (assets.length >= MAX_IMAGES) break

      const operator = operators.fnArray[index]
      const args = operators.argsArray[index]
      let imageData
      let objectId

      if (operator === pdfjsLib.OPS.paintImageXObject) {
        objectId = args?.[0]
        if (typeof objectId !== 'string') continue

        if (assetById.has(objectId)) {
          blocks.push({
            type: 'image',
            src: assetById.get(objectId),
            alt: 'Image extracted from PDF',
          })
          continue
        }

        try {
          imageData = await getImageObject(page, objectId)
        } catch {
          continue
        }
      } else if (operator === pdfjsLib.OPS.paintInlineImageXObject) {
        imageData = args?.[0]
      } else {
        continue
      }

      const blob = await encodeImage(imageData)
      if (!blob) continue

      const path = `images/image-${assets.length + 1}.png`
      assets.push({
        path,
        mediaType: 'image/png',
        data: blob,
      })

      if (objectId) assetById.set(objectId, path)

      blocks.push({
        type: 'image',
        src: path,
        alt: 'Image extracted from PDF',
      })
    }
  } catch {
    // Image extraction is best-effort; readable text should still be exported.
  }

  return blocks
}

function getMetadataValue(metadata, key) {
  try {
    const value = metadata?.get?.(key)
    const candidate = Array.isArray(value) ? value.find((item) => typeof item === 'string') : value

    return typeof candidate === 'string' ? cleanText(candidate) : ''
  } catch {
    return ''
  }
}

/**
 * Extracts a PDF into a reflowable EPUB 3 Blob.
 * All processing happens locally in the browser.
 */
export async function pdfToEpub(file, onProgress) {
  if (!file || (file.type !== 'application/pdf' && !file.name?.toLowerCase().endsWith('.pdf'))) {
    throw new Error('Please select a valid PDF file.')
  }

  onProgress?.(0.02, 'Opening PDF…')

  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await loadPdf(data)

  try {
    const documentMetadata = await pdf.getMetadata()
    const info = documentMetadata.info || {}
    const xmp = documentMetadata.metadata

    const title = cleanText(info.Title) || cleanText(file.name.replace(/\.pdf$/i, '')) || 'Untitled'
    const creator = cleanText(info.Author)
    let language = getMetadataValue(xmp, 'dc:language')

    const chapters = []
    const assets = []
    const assetById = new Map()
    let extractedText = false
    let detectedLanguage = ''

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      onProgress?.(
        0.05 + ((pageNumber - 1) / pdf.numPages) * 0.85,
        `Extracting page ${pageNumber} of ${pdf.numPages}…`,
      )

      const page = await pdf.getPage(pageNumber)
      const textContent = await page.getTextContent()
      const lines = groupTextLines(textContent.items)
      const textBlocks = linesToBlocks(lines)

      if (textBlocks.length) extractedText = true
      if (!detectedLanguage && textContent.lang) detectedLanguage = textContent.lang

      const imageBlocks = await extractPageImages(page, assets, assetById)
      const pageBlocks = [...textBlocks, ...imageBlocks]

      if (pageBlocks.length) {
        const chapterIndex = Math.floor((pageNumber - 1) / PAGES_PER_CHAPTER)

        if (!chapters[chapterIndex]) {
          const firstPage = chapterIndex * PAGES_PER_CHAPTER + 1
          const lastPage = Math.min(firstPage + PAGES_PER_CHAPTER - 1, pdf.numPages)
          chapters[chapterIndex] = {
            title: `Pages ${firstPage}–${lastPage}`,
            blocks: [],
          }
        }

        chapters[chapterIndex].blocks.push(...pageBlocks)
      }

      page.cleanup?.()
    }

    if (!extractedText) {
      throw new Error(
        'No selectable text was found. This appears to be a scanned or image-only PDF. OCR is not supported.',
      )
    }

    if (!language) language = detectedLanguage || 'en'

    const usableChapters = chapters.filter((chapter) => chapter?.blocks.length)

    if (!usableChapters.length) {
      throw new Error('No readable content could be extracted from this PDF.')
    }

    onProgress?.(0.93, 'Building EPUB…')

    const blob = await buildEpub({
      metadata: { title, creator, language },
      chapters: usableChapters,
      assets,
    })

    onProgress?.(1, 'Done')
    return blob
  } finally {
    await pdf.cleanup()
  }
}
