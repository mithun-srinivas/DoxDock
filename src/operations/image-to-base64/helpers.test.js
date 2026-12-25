import { it, expect } from 'vitest'

import { decodeUri } from './helpers.js'
it('accepts supported image signatures and rejects malformed URIs', async () => {
  for (const [mime, raw] of [
    ['png', '\x89PNG\r\n\x1a\n'],
    ['jpeg', '\xff\xd8\xff'],
    ['webp', 'RIFF0000WEBP'],
    ['svg+xml', '<svg></svg>'],
  ]) {
    const result = decodeUri('data:image/' + mime + ';base64,' + btoa(raw))
    expect(result.blob.type).toBe('image/' + mime)
    expect(result.blob.size).toBe(raw.length)
  }
  expect(await decodeUri('data:image/svg+xml,%3Csvg%3E%3C/svg%3E').blob.text()).toBe('<svg></svg>')
  for (const bad of [
    '',
    'data:image/png;base64,!!!',
    'data:image/png;base64,YQ==',
    'data:text/html;base64,YQ==',
  ])
    expect(() => decodeUri(bad)).toThrow(/Invalid/)
})
