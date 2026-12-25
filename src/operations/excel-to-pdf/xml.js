// A small XML reader for workbook parts. Web workers have no DOMParser.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function decodeEntities(text) {
  if (!text.includes('&')) return text
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex, dec, name) => {
    if (name) return ENTITIES[name] ?? whole
    const code = hex ? parseInt(hex, 16) : Number(dec)
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}

/** Attributes of one tag, by name. `prefixes` keeps names such as "office:value" whole. */
function attributes(source, prefixes) {
  const found = {}
  for (const [, name, double, single] of source.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    found[prefixes ? name : name.replace(/^(?!xml:|r:)\w+:/, '')] = decodeEntities(double ?? single)
  }
  return found
}

// 1 CDATA, 2 closing slash, 3 name, 4 attributes, 5 self-closing slash
const MARKUP =
  /<(?:!\[CDATA\[([\s\S]*?)\]\]>|!--[\s\S]*?-->|\?[\s\S]*?\?>|![^>]*>|(\/?)([^\s/>]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>)/g

/**
 * Walk through a part and call `open(name, attrs)`, `text(string)` and `close(name)`.
 * Names come without their prefix unless `prefixes` is set.
 */
export function walkXml(source, { open, text, close }, prefixes = false) {
  const stack = []
  let at = 0
  for (const match of source.matchAll(MARKUP)) {
    if (stack.length && match.index > at) text?.(decodeEntities(source.slice(at, match.index)))
    at = match.index + match[0].length
    if (match[1] !== undefined) text?.(match[1])
    if (!match[3]) continue
    const name = prefixes ? match[3] : match[3].slice(match[3].indexOf(':') + 1)
    if (match[2]) {
      if (stack.pop() !== name) throw new Error(`unexpected </${name}>`)
      close?.(name)
      continue
    }
    open?.(name, attributes(match[4], prefixes))
    if (match[5]) close?.(name)
    else stack.push(name)
  }
  if (stack.length) throw new Error(`<${stack.at(-1)}> is not closed`)
}
