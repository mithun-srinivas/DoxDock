import { readAsDataURL } from '../../lib/download.js'
const formats = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' }
export function decodeUri(input) {
  const parts = /^data:(image\/(?:png|jpeg|webp|svg\+xml))(?:;charset=utf-8)?(;base64)?,([\s\S]+)$/i.exec(
    input.trim(),
  )
  const invalid = new Error('Invalid image Data URI. Use a PNG, JPEG, WebP or SVG data: value.')
  if (!parts) throw invalid
  const type = parts[1].toLowerCase()
  let bytes
  try {
    if (parts[2]) {
      const raw = atob(parts[3])
      bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
    } else if (type === 'image/svg+xml') bytes = new TextEncoder().encode(decodeURIComponent(parts[3]))
    else throw invalid
  } catch {
    throw invalid
  }
  const header = String.fromCharCode(...bytes.subarray(0, 12))
  const valid = {
    'image/png': header.startsWith('\x89PNG\r\n\x1a\n'),
    'image/jpeg': header.startsWith('\xff\xd8\xff'),
    'image/webp': header.startsWith('RIFF') && header.slice(8) === 'WEBP',
    'image/svg+xml': type === 'image/svg+xml' && /<svg(?:\s|\/?>)/i.test(new TextDecoder().decode(bytes)),
  }
  if (!valid[type]) throw invalid
  return { blob: new Blob([bytes], { type }), filename: 'image.' + formats[type] }
}
export async function encode(file) {
  if (!Object.hasOwn(formats, file.type)) throw new Error('Choose a PNG, JPEG, WebP or SVG image.')
  return readAsDataURL(file)
}
