export const SUPPORTED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
])

const MIME_TO_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
}

/**
 * Return the file extension for a supported image MIME type.
 * @param {string} mime
 * @returns {string}
 */
export function getExtensionForMime(mime) {
  return MIME_TO_EXT[mime] || 'bin'
}

/**
 * Encode a File/Blob into a Base64 Data URI using FileReader.
 * @param {Blob} file
 * @returns {Promise<{dataUri:string, mime:string, bytes:number, encodedBytes:number}>}
 */
export function encodeImageToDataUri(file) {
  if (!file) {
    return Promise.reject(new Error('No file provided.'))
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read this image file.'))
    reader.onload = () => {
      const dataUri = String(reader.result || '')
      resolve({
        dataUri,
        mime: file.type || 'application/octet-stream',
        bytes: file.size ?? 0,
        encodedBytes: dataUri.length,
      })
    }
    reader.readAsDataURL(file)
  })
}

/**
 * Parse and validate an image Data URI (base64 or plain/percent-encoded SVG).
 * @param {string} input
 * @returns {{mime:string, isBase64:boolean, data:string}}
 */
export function parseDataUri(input) {
  const trimmed = String(input || '').trim()
  if (!trimmed.startsWith('data:')) {
    throw new Error('Invalid Data URI: it must start with "data:".')
  }
  const commaIndex = trimmed.indexOf(',')
  if (commaIndex === -1) {
    throw new Error('Invalid Data URI: missing comma separating header and data.')
  }
  const header = trimmed.slice(5, commaIndex)
  const data = trimmed.slice(commaIndex + 1)
  if (!data) {
    throw new Error('Invalid Data URI: data payload is empty.')
  }

  const parts = header.split(';').map((p) => p.trim().toLowerCase())
  const isBase64 = parts.includes('base64')
  const mime = parts[0] || ''

  if (!SUPPORTED_MIME_TYPES.has(mime)) {
    throw new Error(
      `Unsupported image type "${mime || 'unknown'}". Supported types: PNG, JPEG, WebP, SVG.`,
    )
  }

  return { mime, isBase64, data }
}

/**
 * Decode an image Data URI back into a Blob with filename metadata.
 * @param {string} input
 * @returns {{blob:Blob, mime:string, bytes:number, filename:string}}
 */
export function decodeDataUriToBlob(input) {
  const { mime, isBase64, data } = parseDataUri(input)

  let bytes
  if (isBase64) {
    const cleaned = data.replace(/\s+/g, '')
    let binary
    try {
      binary = atob(cleaned)
    } catch {
      throw new Error('Invalid Base64 data in Data URI.')
    }
    bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
  } else {
    let decoded
    try {
      decoded = decodeURIComponent(data)
    } catch {
      throw new Error('Invalid URL-encoded data in Data URI.')
    }
    bytes = new TextEncoder().encode(decoded)
  }

  const blob = new Blob([bytes], { type: mime })
  const ext = getExtensionForMime(mime)
  return {
    blob,
    mime,
    bytes: bytes.length,
    filename: `decoded-image.${ext}`,
  }
}
