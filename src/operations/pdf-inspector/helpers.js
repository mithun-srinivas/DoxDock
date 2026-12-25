import { PDFDict, PDFDocument, PDFName } from 'pdf-lib'
import { formatBytes } from '../../lib/format.js'

function fonts(pdf) {
  const names = new Set()
  for (const [, dict] of pdf.context.enumerateIndirectObjects()) {
    if (!(dict instanceof PDFDict) || dict.get(PDFName.of('Type')) !== PDFName.of('Font')) continue
    const name = dict.lookup(PDFName.of('BaseFont'))?.decodeText?.()
    if (!name) continue
    const descriptor = dict.lookup(PDFName.of('FontDescriptor'))
    const embedded =
      descriptor instanceof PDFDict &&
      ['FontFile', 'FontFile2', 'FontFile3'].some((key) => descriptor.has(PDFName.of(key)))
    if (dict.has(PDFName.of('DescendantFonts'))) continue
    names.add(name + (embedded ? ' (embedded)' : ' (referenced)'))
  }
  return [...names].join(', ') || 'None detected'
}
export async function inspect(file) {
  const bytes = await file.arrayBuffer()
  const version = new TextDecoder().decode(bytes.slice(0, 1024)).match(/%PDF-([0-9.]+)/)?.[1]
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
  const summary = [
    ['File', file.name],
    ['Size', formatBytes(file.size)],
    ['PDF version', version],
    ['Encryption', pdf.isEncrypted ? 'Encrypted' : 'None'],
  ]
  if (pdf.isEncrypted) return { summary, pages: [], locked: true }
  const pages = pdf.getPages().map((page, i) => {
    const { width, height } = page.getCropBox()
    const [w, h] = page.getRotation().angle % 180 ? [height, width] : [width, height]
    const direction = w === h ? 'Square' : w > h ? 'Landscape' : 'Portrait'
    return ['Page ' + (i + 1), +w.toFixed(2) + ' × ' + +h.toFixed(2) + ' pt · ' + direction]
  })
  summary.push(['Pages', pages.length], ['Fonts', fonts(pdf)])
  for (const field of [
    'Title',
    'Author',
    'Subject',
    'Keywords',
    'Creator',
    'Producer',
    'CreationDate',
    'ModificationDate',
  ]) {
    try {
      const value = pdf['get' + field]()
      if (value) summary.push([field, value instanceof Date ? value.toLocaleString() : value])
    } catch {
      summary.push([field, 'Unreadable'])
    }
  }
  return { summary, pages }
}
