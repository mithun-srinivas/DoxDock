#!/usr/bin/env node

// Static analysis: scan source files for external URL references that would
// violate DoxDock's "zero external network" guarantee. This catches:
//   - CDN links (`cdn.jsdelivr.net`, `unpkg.com`, etc.)
//   - External fonts (`fonts.googleapis.com`)
//   - Analytics pings, API calls, or any absolute URL to a foreign host
//
// Allowed patterns (not flagged):
//   - github.com/mithun-srinivas/DoxDock  (documentation links)
//   - github.com/OSCode-Community         (supporter link)
//   - doxdock.vercel.app                  (our own deployment)
//   - opensource.org                      (license reference)
//   - Localhost, `self`, or relative URLs; data: and blob: URIs
//
// Test files (*.test.js / *.test.jsx) are skipped: they are never bundled or
// shipped to users, and often contain URL literals on purpose (e.g. asserting
// that an external <img src> or <iframe> is stripped by a sanitizer), which are
// not network references in the shipped app.
//
// Uses only Node built-ins (no `glob`) so it runs in CI without `npm install`.

import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(root, 'src')
const EXTENSIONS = new Set(['.js', '.jsx', '.html', '.css'])

const ALLOWED_HOSTS = [
  'github.com/mithun-srinivas/DoxDock',
  'github.com/OSCode-Community',
  'doxdock.vercel.app',
  'opensource.org',
]

// XML namespace identifiers required by EPUB 3; these are not network requests.
const ALLOWED_NAMESPACE_URLS = [
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/2000/svg',
  'http://www.idpf.org/2007/ops',
  'http://www.idpf.org/2007/opf',
  'http://purl.org/dc/elements/1.1/',
]

// Absolute http(s) URLs; captures host+path so we can allowlist our own hosts.
const URL_RE = /(?:https?:\/\/)([^\s"'`)>\]}]+)/gi

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (EXTENSIONS.has(path.extname(entry.name)) && !/\.test\.jsx?$/.test(entry.name))
      out.push(full)
  }
  return out
}

let violations = 0

for (const abs of walk(SRC)) {
  const rel = path.relative(root, abs)
  const content = readFileSync(abs, 'utf-8')
  let match
  URL_RE.lastIndex = 0
  while ((match = URL_RE.exec(content)) !== null) {
    const url = match[0]
    const host = match[1]
    const allowed =
      ALLOWED_NAMESPACE_URLS.includes(url) ||
      ALLOWED_HOSTS.some((a) => host.startsWith(a) || host.endsWith(a))
    if (!allowed) {
      const line = content.slice(0, match.index).split('\n').length
      console.error(`  FAIL  ${rel}:${line}  ${url}`)
      violations++
    }
  }
}

if (violations) {
  console.error(`\n❌ ${violations} external URL(s) found. DoxDock must not reference external hosts in source code.`)
  process.exit(1)
} else {
  console.log('✅ No external URL references found in source.')
}
