// Parse an HTML string into the pdfLayout block model using the browser's
// native DOMParser (no external library). Maps common HTML elements to
// blocks and inline runs, including locally embedded PNG/JPEG images.
// CSS styling and precise browser layout are not reproduced.

function inlineRuns(node, style = {}) {
  const runs = []
  const walk = (n, st) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const text = n.textContent.replace(/\s+/g, ' ')
      if (text) runs.push({ text, ...st })
      return
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return
    const tag = n.tagName.toLowerCase()
    const next = { ...st }
    if (tag === 'strong' || tag === 'b') next.bold = true
    if (tag === 'em' || tag === 'i') next.italic = true
    if (tag === 'code') next.code = true
    if (tag === 'br') {
      runs.push({ text: '\n', ...st })
      return
    }
    if (tag === 'a') {
      const href = n.getAttribute('href')
      const label = n.textContent.replace(/\s+/g, ' ').trim()
      if (href && href !== label && !href.startsWith('#')) {
        runs.push({ text: `${label} (${href})`, ...next })
        return
      }
    }
    for (const child of n.childNodes) walk(child, next)
  }
  walk(node, style)
  return runs.length ? runs : [{ text: '' }]
}

function pushRichContent(element, blocks, type, level) {
  let runs = []

  const flush = () => {
    if (!runs.length) return

    const block = {
      type,
      runs,
    }

    if (level) {
      block.level = level
    }

    blocks.push(block)
    runs = []
  }

  const walk = (node, style = {}) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent.replace(/\s+/g, ' ')

      if (text) {
        runs.push({
          text,
          ...style,
        })
      }

      return
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return
    }

    const tag = node.tagName.toLowerCase()

    if (tag === 'img') {
      flush()

      const src = node.getAttribute('src') || ''

      if (
        /^data:image\/(png|jpeg);base64,[a-z0-9+/]+=*$/i.test(src) &&
        src.length <= 7_000_000
      ) {
        blocks.push({
          type: 'image',
          dataUrl: src,
          alt: node.getAttribute('alt') || '',
        })
      }

      return
    }

    const nextStyle = { ...style }

    if (tag === 'strong' || tag === 'b') {
      nextStyle.bold = true
    }

    if (tag === 'em' || tag === 'i') {
      nextStyle.italic = true
    }

    if (tag === 'code') {
      nextStyle.code = true
    }

    if (tag === 'br') {
      runs.push({
        text: '\n',
        ...nextStyle,
      })

      return
    }

    for (const child of node.childNodes) {
      walk(child, nextStyle)
    }
  }

  for (const child of element.childNodes) {
    walk(child)
  }

  flush()
}

export function htmlToBlocks(html) {
  const doc = new DOMParser().parseFromString(String(html), 'text/html')
  const blocks = []

  const handleList = (listEl, ordered, depth) => {
    let index = 1
    for (const li of listEl.children) {
      if (li.tagName?.toLowerCase() !== 'li') continue
      // Text of this li excluding nested lists
      const clone = li.cloneNode(true)
      const nested = []
      clone.querySelectorAll('ul, ol').forEach((sub) => {
        nested.push(sub)
        sub.remove()
      })
      blocks.push({
        type: 'listitem',
        ordered,
        index: index++,
        depth,
        runs: inlineRuns(clone),
      })
      for (const subList of li.querySelectorAll(':scope > ul, :scope > ol')) {
        handleList(subList, subList.tagName.toLowerCase() === 'ol', depth + 1)
      }
    }
  }

  const walk = (node) => {
    for (const el of node.children) {
      const tag = el.tagName.toLowerCase()
      if (/^h[1-6]$/.test(tag)) {
        pushRichContent(
          el,
          blocks,
          'heading',
          parseInt(tag[1], 10),
        )
      } else if (tag === 'p') {
        pushRichContent(
          el,
          blocks,
          'paragraph',
        )
      } else if (tag === 'ul' || tag === 'ol') {
        handleList(el, tag === 'ol', 0)
      } else if (tag === 'blockquote') {
        pushRichContent(
          el,
          blocks,
          'blockquote',
        )
      } else if (tag === 'pre') {
        blocks.push({ type: 'code', text: el.textContent.replace(/\n$/, '') })
      } else if (tag === 'hr') {
        blocks.push({ type: 'hr' })
      } else if (tag === 'img') {
        const src = el.getAttribute('src') || ''

        if (
          /^data:image\/(png|jpeg);base64,[a-z0-9+/]+=*$/i.test(src) &&
          src.length <= 7_000_000
        ) {
          blocks.push({
            type: 'image',
            dataUrl: src,
            alt: el.getAttribute('alt') || '',
          })
        }
      } else if (['div', 'section', 'article', 'main', 'header', 'footer', 'body'].includes(tag)) {
        walk(el) // recurse into containers
      } else if (tag === 'table') {
        // Flatten table rows into pipe-joined paragraphs (approximate).
        for (const row of el.querySelectorAll('tr')) {
          const cells = [...row.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim())
          blocks.push({ type: 'paragraph', runs: [{ text: cells.join('  |  ') }] })
        }
      } else {
        const text = el.textContent.replace(/\s+/g, ' ').trim()
        if (text) blocks.push({ type: 'paragraph', runs: inlineRuns(el) })
      }
    }
  }

  walk(doc.body)
  return blocks.length ? blocks : [{ type: 'paragraph', runs: [{ text: '' }] }]
}
