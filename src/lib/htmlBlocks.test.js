/* @vitest-environment jsdom */

import { describe, expect, it } from 'vitest'
import { htmlToBlocks } from './htmlBlocks.js'

describe('htmlToBlocks', () => {
  it('parses headings and paragraphs', () => {
    const blocks = htmlToBlocks(
      '<h1>My document</h1><p>Hello world</p>',
    )

    expect(blocks[0].type).toBe('heading')
    expect(blocks[0].runs[0].text).toBe('My document')

    expect(blocks[1].type).toBe('paragraph')
    expect(blocks[1].runs[0].text).toBe('Hello world')
  })

  it('preserves bold and italic formatting', () => {
    const blocks = htmlToBlocks(
      '<p>Hello <strong>bold</strong> and <em>italic</em></p>',
    )

    expect(blocks[0].runs).toContainEqual({
      text: 'bold',
      bold: true,
    })

    expect(blocks[0].runs).toContainEqual({
      text: 'italic',
      italic: true,
    })
  })

  it('preserves embedded images in document order', () => {
    const image =
      'data:image/png;base64,aGVsbG8='

    const blocks = htmlToBlocks(
      `<p>Before image <img src="${image}" alt="Example"> after image</p>`,
    )

    expect(blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'image',
      'paragraph',
    ])

    expect(blocks[1].dataUrl).toBe(image)
    expect(blocks[1].alt).toBe('Example')
  })

  it('ignores external images', () => {
    const externalUrl = 'https://' + 'example.com/image.png'

    const blocks = htmlToBlocks(
      `<p>Before</p><img src="${externalUrl}">`,
    )

    expect(blocks.some((block) => block.type === 'image')).toBe(false)
  })

  it('supports ordered and unordered lists', () => {
    const blocks = htmlToBlocks(
      '<ul><li>One</li><li>Two</li></ul><ol><li>Three</li></ol>',
    )

    expect(blocks).toHaveLength(3)
    expect(blocks[0].type).toBe('listitem')
    expect(blocks[0].ordered).toBe(false)
    expect(blocks[2].ordered).toBe(true)
  })
})