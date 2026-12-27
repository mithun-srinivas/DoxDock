/* @vitest-environment jsdom */

import { describe, expect, it } from 'vitest'
import { sanitizeEditorHtml } from './helpers.js'

describe('sanitizeEditorHtml', () => {
  it('preserves supported formatting', () => {
    const result = sanitizeEditorHtml(
      '<h1>Title</h1><p><strong>Bold</strong> and <em>italic</em></p>',
    )

    expect(result).toContain('<h1>Title</h1>')
    expect(result).toContain('<strong>Bold</strong>')
    expect(result).toContain('<em>italic</em>')
  })

  it('removes scripts and unsafe elements', () => {
    const externalUrl = 'https://' + 'example.com'

    const result = sanitizeEditorHtml(
      `<p>Hello</p><script>alert(1)</script><iframe src="${externalUrl}"></iframe>`,
    )

    expect(result).toContain('Hello')
    expect(result).not.toContain('<script')
    expect(result).not.toContain('<iframe')
  })

  it('removes event handler attributes', () => {
    const result = sanitizeEditorHtml(
      '<p onclick="alert(1)">Hello</p>',
    )

    expect(result).toContain('Hello')
    expect(result).not.toContain('onclick')
  })

  it('preserves locally embedded PNG images', () => {
    const result = sanitizeEditorHtml(
      '<img src="data:image/png;base64,aGVsbG8=" alt="Example">',
    )

    expect(result).toContain('data:image/png;base64,aGVsbG8=')
    expect(result).toContain('alt="Example"')
  })

  it('removes remote images', () => {
    const externalUrl = 'https://' + 'example.com/image.png'

    const result = sanitizeEditorHtml(
      `<img src="${externalUrl}">`,
    )

    expect(result).not.toContain('<img')
    expect(result).not.toContain('https://')
  })

  it('removes unsupported image formats', () => {
    const result = sanitizeEditorHtml(
      '<img src="data:image/gif;base64,aGVsbG8=">',
    )

    expect(result).not.toContain('<img')
  })

  it('unwraps unsupported formatting elements but preserves text', () => {
    const result = sanitizeEditorHtml(
      '<p>Hello <span class="custom">world</span></p>',
    )

    expect(result).toContain('Hello')
    expect(result).toContain('world')
    expect(result).not.toContain('<span')
  })
})
