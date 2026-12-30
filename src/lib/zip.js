import { zipSync } from 'fflate'

function uniqueFilename(filename, used) {
  if (!used.has(filename)) return filename
  const lastSlash = Math.max(filename.lastIndexOf('/'), filename.lastIndexOf('\\'))
  const dot = filename.lastIndexOf('.')
  const hasExt = dot > lastSlash + 1
  const stem = hasExt ? filename.slice(0, dot) : filename
  const ext = hasExt ? filename.slice(dot) : ''
  let n = 2
  let candidate = `${stem}-${n}${ext}`
  while (used.has(candidate)) {
    n += 1
    candidate = `${stem}-${n}${ext}`
  }
  return candidate
}

// Bundle multiple results into a single .zip, entirely in-memory / in-browser.
// `files` = [{ filename, blob }]. Returns a Blob.
export async function zipFiles(files) {
  const entries = {}
  const used = new Set()
  for (const { filename, blob } of files) {
    const name = uniqueFilename(filename, used)
    used.add(name)
    const buf = new Uint8Array(await blob.arrayBuffer())
    // Store already-compressed formats (jpg/png/pdf) without re-deflating.
    const lower = name.toLowerCase()
    const precompressed = /\.(jpg|jpeg|png|webp|gif|pdf|zip)$/.test(lower)
    entries[name] = [buf, { level: precompressed ? 0 : 6 }]
  }
  const zipped = zipSync(entries)
  return new Blob([zipped], { type: 'application/zip' })
}
