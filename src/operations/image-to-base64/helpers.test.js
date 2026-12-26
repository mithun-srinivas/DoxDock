// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import {
  encodeImageToDataUri,
  parseDataUri,
  decodeDataUriToBlob,
  getExtensionForMime,
} from './helpers.js'

const TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII='

describe('getExtensionForMime', () => {
  it('maps supported MIME types to file extensions', () => {
    expect(getExtensionForMime('image/png')).toBe('png')
    expect(getExtensionForMime('image/jpeg')).toBe('jpg')
    expect(getExtensionForMime('image/webp')).toBe('webp')
    expect(getExtensionForMime('image/svg+xml')).toBe('svg')
    expect(getExtensionForMime('application/octet-stream')).toBe('bin')
  })
})

describe('parseDataUri', () => {
  it('parses valid PNG, JPEG, WebP, and SVG Data URIs', () => {
    expect(parseDataUri(TINY_PNG_DATA_URI)).toMatchObject({
      mime: 'image/png',
      isBase64: true,
    })
    expect(parseDataUri('data:image/jpeg;base64,/9j/4AAQ')).toMatchObject({
      mime: 'image/jpeg',
      isBase64: true,
    })
    expect(parseDataUri('data:image/webp;base64,UklGRg==')).toMatchObject({
      mime: 'image/webp',
      isBase64: true,
    })
    expect(parseDataUri('data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E')).toMatchObject({
      mime: 'image/svg+xml',
      isBase64: false,
    })
  })

  it('rejects missing data: prefix, missing comma, empty payload, and unsupported types', () => {
    expect(() => parseDataUri('https://example.com/a.png')).toThrow(/start with "data:"/)
    expect(() => parseDataUri('data:image/png;base64')).toThrow(/missing comma/)
    expect(() => parseDataUri('data:image/png;base64,')).toThrow(/empty/)
    expect(() => parseDataUri('data:text/plain;base64,SGVsbG8=')).toThrow(/Unsupported image type/)
  })
})

describe('decodeDataUriToBlob', () => {
  it('decodes a base64 PNG Data URI into a Blob', () => {
    const res = decodeDataUriToBlob(TINY_PNG_DATA_URI)
    expect(res.mime).toBe('image/png')
    expect(res.filename).toBe('decoded-image.png')
    expect(res.bytes).toBeGreaterThan(0)
    expect(res.blob).toBeInstanceOf(Blob)
    expect(res.blob.type).toBe('image/png')
  })

  it('decodes a URL-encoded SVG Data URI into a Blob', async () => {
    const svgUri = 'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3C%2Fsvg%3E'
    const res = decodeDataUriToBlob(svgUri)
    expect(res.mime).toBe('image/svg+xml')
    expect(res.filename).toBe('decoded-image.svg')
    const text = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(reader.error)
      reader.readAsText(res.blob)
    })
    expect(text).toContain('<svg')
  })

  it('throws on invalid base64 payload', () => {
    expect(() => decodeDataUriToBlob('data:image/png;base64,!!!not-base64!!!')).toThrow(
      /Invalid Base64/,
    )
  })
})

describe('encodeImageToDataUri', () => {
  it('encodes a Blob to a Data URI with byte counts', async () => {
    const blob = new Blob(['<svg></svg>'], { type: 'image/svg+xml' })
    const res = await encodeImageToDataUri(blob)
    expect(res.dataUri.startsWith('data:image/svg+xml;base64,')).toBe(true)
    expect(res.mime).toBe('image/svg+xml')
    expect(res.bytes).toBe(blob.size)
    expect(res.encodedBytes).toBe(res.dataUri.length)
  })

  it('rejects when no file is provided', async () => {
    await expect(encodeImageToDataUri(null)).rejects.toThrow(/No file provided/)
  })
})
