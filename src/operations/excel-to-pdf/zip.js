import { Inflate } from 'fflate'

// Opens a zip without loading or unpacking all of it: the directory at the end
// says where each part is, and fflate inflates only the parts that are asked for.

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})

const view = async (blob, from, to) => {
  const bytes = await blob.slice(from, to).arrayBuffer()
  if (bytes.byteLength !== to - from) throw new Error('the file ends too early')
  return new DataView(bytes)
}

const damaged = (name) => new Error(`${name} is damaged`)

/** Find the central directory. Returns its offset and size. */
async function findDirectory(blob) {
  // The end record is 22 bytes plus an optional comment of up to 65,535 bytes.
  const start = Math.max(0, blob.size - 22 - 0xffff)
  const tail = await view(blob, start, blob.size)
  let at = tail.byteLength - 22
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--
  if (at < 0) throw new Error('no zip directory found')
  const size = tail.getUint32(at + 12, true)
  const offset = tail.getUint32(at + 16, true)

  // Zip64 files keep the real numbers in a second record, which a locator points to.
  if (at < 20 || tail.getUint32(at - 20, true) !== 0x07064b50) return { size, offset }
  const recordAt = Number(tail.getBigUint64(at - 12, true))
  const record = await view(blob, recordAt, recordAt + 56)
  if (record.getUint32(0, true) !== 0x06064b50) throw new Error('no zip directory found')
  return { size: Number(record.getBigUint64(40, true)), offset: Number(record.getBigUint64(48, true)) }
}

function readEntry(dir, at) {
  const nameEnd = at + 46 + dir.getUint16(at + 28, true)
  const extraEnd = nameEnd + dir.getUint16(at + 30, true)
  const bytes = new Uint8Array(dir.buffer, at + 46, nameEnd - at - 46)
  const entry = {
    name: new TextDecoder().decode(bytes),
    encrypted: Boolean(dir.getUint16(at + 8, true) & 1),
    method: dir.getUint16(at + 10, true),
    crc: dir.getUint32(at + 16, true),
    packed: dir.getUint32(at + 20, true),
    size: dir.getUint32(at + 24, true),
    offset: dir.getUint32(at + 42, true),
  }
  // Numbers that do not fit 32 bits are in the Zip64 extra field, in this order.
  for (let x = nameEnd; x + 4 <= extraEnd; x += 4 + dir.getUint16(x + 2, true)) {
    if (dir.getUint16(x, true) !== 1) continue
    let next = x + 4
    for (const key of ['size', 'packed', 'offset']) {
      if (entry[key] !== 0xffffffff) continue
      entry[key] = Number(dir.getBigUint64(next, true))
      next += 8
    }
  }
  return { entry, end: extraEnd + dir.getUint16(at + 32, true) }
}

const clean = (path) => path.replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase()

/**
 * @param {Blob} blob
 * @param {number} maxBytes the most that one part may unpack to
 */
export async function openZip(blob, maxBytes) {
  const { size, offset } = await findDirectory(blob)
  const dir = await view(blob, offset, offset + size)
  const entries = new Map()
  for (let at = 0; at + 46 <= dir.byteLength && dir.getUint32(at, true) === 0x02014b50;) {
    const { entry, end } = readEntry(dir, at)
    entries.set(clean(entry.name), entry)
    at = end
  }

  /** Unpack one part as text. The limit is on real output, whatever size the file claims. */
  async function text(path) {
    const entry = entries.get(clean(path))
    if (!entry) throw new Error(`${path} is missing`)
    if (entry.encrypted) throw new Error('the file is encrypted')
    if (entry.method !== 0 && entry.method !== 8) throw new Error(`${path} uses an unknown compression`)
    const local = await view(blob, entry.offset, entry.offset + 30)
    if (local.getUint32(0, true) !== 0x04034b50) throw damaged(path)
    const from = entry.offset + 30 + local.getUint16(26, true) + local.getUint16(28, true)
    const packed = new Uint8Array((await view(blob, from, from + entry.packed)).buffer)

    const out = []
    let decoder
    let total = 0
    let crc = -1
    const take = (chunk) => {
      total += chunk.length
      if (total > maxBytes) throw new Error(`${path} is too large to unpack`)
      for (let i = 0; i < chunk.length; i++) crc = CRC_TABLE[(crc ^ chunk[i]) & 255] ^ (crc >>> 8)
      if (!decoder && chunk.length) {
        const mark = (chunk[0] << 8) | chunk[1]
        decoder = new TextDecoder(mark === 0xfffe ? 'utf-16le' : mark === 0xfeff ? 'utf-16be' : 'utf-8')
      }
      if (chunk.length) out.push(decoder.decode(chunk, { stream: true }))
    }
    if (entry.method === 0) take(packed)
    else {
      const inflate = new Inflate(take)
      // Small steps, so a "zip bomb" is stopped soon after it passes the limit.
      for (let at = 0; at < packed.length; at += 65536) {
        inflate.push(packed.subarray(at, at + 65536), at + 65536 >= packed.length)
      }
    }
    if (total !== entry.size || (crc ^ -1) >>> 0 !== entry.crc) throw damaged(path)
    if (decoder) out.push(decoder.decode())
    return out.join('')
  }

  return { has: (path) => entries.has(clean(path)), text }
}
