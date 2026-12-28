import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { operations } from './registry.js'

const iconFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../components/Icon.jsx',
)

it('every operation meta.js icon exists in Icon.jsx', () => {
  const src = readFileSync(iconFile, 'utf8')
  const block = src.split('const P = {')[1].split('\n}')[0]
  const validIcons = new Set([...block.matchAll(/^\s*([a-zA-Z0-9_]+)\s*:/gm)].map((m) => m[1]))

  const missing = operations
    .filter((op) => !validIcons.has(op.icon))
    .map((op) => `${op.id}: "${op.icon}"`)

  expect(missing, `Missing icons in Icon.jsx: ${missing.join(', ')}`).toEqual([])
})