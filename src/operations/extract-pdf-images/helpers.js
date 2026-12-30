
import { loadPdf, pdfjsLib } from '../../lib/pdfjs.js'

const MAX_IMAGES = 100
const MAX_IMAGE_DIMENSION = 4096
const MAX_IMAGE_PIXELS = 16_000_000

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

export async function extractPdfImages(file, onProgress) {
  onProgress?.(0.05, 'Opening PDF…')

  let pdf
  const images = []
  const skipped = { count: 0, formats: new Set() }
  const seen = new Set()
  let imageIndex = 0

  try {
    const data = new Uint8Array(await file.arrayBuffer())
    pdf = await loadPdf(data)

    const totalPages = pdf.numPages

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      if (images.length >= MAX_IMAGES) break

      onProgress?.(
        0.1 + (pageNumber / totalPages) * 0.8,
        `Scanning page ${pageNumber} of ${totalPages}…`,
      )

      const page = await pdf.getPage(pageNumber)

      try {
        const operators = await page.getOperatorList()

        for (let index = 0; index < operators.fnArray.length; index += 1) {
          if (images.length >= MAX_IMAGES) break

          const operator = operators.fnArray[index]
          const args = operators.argsArray[index]

          let imageData
          let objectId

          if (operator === pdfjsLib.OPS.paintImageXObject) {
            objectId = args?.[0]

            if (typeof objectId !== 'string') continue
            if (seen.has(objectId)) continue

            try {
              imageData = await getImageObject(page, objectId)
            } catch {
              skipped.count += 1
              skipped.formats.add('Unavailable image object')
              continue
            }
          } else if (operator === pdfjsLib.OPS.paintInlineImageXObject) {
            imageData = args?.[0]
          } else {
            continue
          }

          if (!imageData) {
            skipped.count += 1
            skipped.formats.add('Missing image data')
            continue
          }

          if (objectId) seen.add(objectId)

          const blob = await encodeImage(imageData)

          if (!blob) {
            skipped.count += 1
            skipped.formats.add('Unsupported image format or dimensions')
            continue
          }

          imageIndex += 1

          images.push({
            blob,
            filename: `image-${String(imageIndex).padStart(3, '0')}.png`,
            width: imageData.width,
            height: imageData.height,
            pageNumber,
          })
        }
      } finally {
        page.cleanup()
      }
    }

    onProgress?.(1, 'Done')

    return { images, skipped }
  } catch (error) {
    throw new Error(
      'Could not extract images from this PDF. Please check that the PDF is readable.',
      { cause: error },
    )
  } finally {
    if (pdf) await pdf.destroy()
  }
}
