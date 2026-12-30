import { drawToCanvas, canvasToBlob } from '../../lib/imageCanvas.js'
import { outName } from '../../lib/imageFormat.js'

const SUPPORTED_OUTPUT_FORMATS = new Set(['jpeg', 'png'])

let libheifPromise = null

/**
 * Lazily instantiate the bundled libheif WASM module once per session.
 * Uses the local self-contained ESM/WASM bundle (no network or CDN requests).
 */
async function getLibheif() {
  if (!libheifPromise) {
    libheifPromise = import('libheif-js/libheif-wasm/libheif-bundle.mjs')
      .then((mod) => (mod.default || mod)())
      .catch((err) => {
        libheifPromise = null
        throw err
      })
  }
  return libheifPromise
}

/**
 * Decode a HEIC/HEIF File/Blob into RGBA pixel data using libheif WASM.
 * Separated from canvas encoding so it can be unit-tested in Node as well.
 * @param {File|Blob} file
 * @returns {Promise<{data: Uint8ClampedArray, width: number, height: number}>}
 */
export async function decodeHeicPixels(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!bytes.length) {
    throw new Error(`"${file.name || 'File'}" is empty.`)
  }

  const libheif = await getLibheif()
  const decoder = new libheif.HeifDecoder()

  let images
  try {
    images = decoder.decode(bytes)
  } catch {
    throw new Error(`Could not decode "${file.name || 'file'}". Make sure it is a valid HEIC or HEIF image.`)
  }

  if (!images || !images.length) {
    throw new Error(`No image found in "${file.name || 'file'}".`)
  }

  const image = images[0]
  try {
    const width = image.get_width()
    const height = image.get_height()
    if (!width || !height) {
      throw new Error(`Invalid image dimensions in "${file.name || 'file'}".`)
    }

    const data = new Uint8ClampedArray(width * height * 4)
    await new Promise((resolve, reject) => {
      image.display({ data, width, height }, (displayData) => {
        if (!displayData) {
          reject(new Error(`Failed to render HEIC image "${file.name || 'file'}".`))
          return
        }
        resolve(displayData)
      })
    })

    return { data, width, height }
  } finally {
    for (const img of images) img.free?.()
  }
}

/**
 * Ensure unique output filenames within a batch so ZIP downloads never collide.
 * @param {string} candidate
 * @param {Set<string>} used
 */
export function uniqueFilename(candidate, used) {
  if (!used.has(candidate)) {
    used.add(candidate)
    return candidate
  }
  const dot = candidate.lastIndexOf('.')
  const stem = dot > 0 ? candidate.slice(0, dot) : candidate
  const ext = dot > 0 ? candidate.slice(dot) : ''
  let n = 2
  while (used.has(`${stem}-${n}${ext}`)) n += 1
  const next = `${stem}-${n}${ext}`
  used.add(next)
  return next
}

/**
 * Convert a single HEIC/HEIF file to JPEG or PNG.
 * @param {File} file
 * @param {{format?: 'jpeg'|'png', quality?: number}} opts
 * @param {(value: number, message?: string) => void} [onProgress]
 */
export async function convertHeicFile(file, opts = {}, onProgress) {
  const { format = 'jpeg', quality = 0.9 } = opts
  if (!SUPPORTED_OUTPUT_FORMATS.has(format)) {
    throw new Error(`Unsupported output format "${format}". Choose JPEG or PNG.`)
  }

  onProgress?.(0.2, `Decoding ${file.name}…`)
  const { data, width, height } = await decodeHeicPixels(file)

  onProgress?.(0.65, `Encoding ${format.toUpperCase()}…`)
  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = width
  srcCanvas.height = height
  const srcCtx = srcCanvas.getContext('2d')
  const imageData = srcCtx.createImageData(width, height)
  imageData.data.set(data)
  srcCtx.putImageData(imageData, 0, 0)

  // Flatten onto white when exporting to JPEG (no alpha channel).
  const outCanvas = drawToCanvas(srcCanvas, {
    background: format === 'jpeg' ? '#ffffff' : undefined,
  })
  const blob = await canvasToBlob(outCanvas, format, quality)

  onProgress?.(1, 'Done')
  return {
    blob,
    filename: outName(file.name || 'image.heic', format),
    before: file.size,
    after: blob.size,
    width,
    height,
  }
}

/**
 * Convert a batch of HEIC/HEIF files to JPEG or PNG.
 * @param {File[]} files
 * @param {{format?: 'jpeg'|'png', quality?: number}} opts
 * @param {(value: number, message?: string) => void} [onProgress]
 */
export async function convertHeicBatch(files, opts = {}, onProgress) {
  if (!files?.length) {
    throw new Error('Select at least one HEIC or HEIF file.')
  }
  const { format = 'jpeg', quality = 0.9 } = opts
  if (!SUPPORTED_OUTPUT_FORMATS.has(format)) {
    throw new Error(`Unsupported output format "${format}". Choose JPEG or PNG.`)
  }

  const results = []
  const usedNames = new Set()

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i]
    const baseProgress = i / files.length
    const span = 1 / files.length

    const res = await convertHeicFile(file, { format, quality }, (p, msg) => {
      onProgress?.(baseProgress + p * span, files.length > 1 ? `(${i + 1}/${files.length}) ${msg}` : msg)
    })
    res.filename = uniqueFilename(res.filename, usedNames)
    results.push(res)
  }

  onProgress?.(1, 'Done')
  return results
}
