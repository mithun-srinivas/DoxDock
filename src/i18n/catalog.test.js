import { expect, it } from 'vitest'
import { operations, searchOperations } from '../registry/registry.js'
import en from './en.js'
import hi from './hi.js'

it('covers the English interface and every tool card in Hindi', () => {
  for (const key of Object.keys(en)) expect(hi[key], key).toBeTruthy()
  for (const { id } of operations) {
    expect(hi[id + '.name'], id).toBeTruthy()
    expect(hi[id + '.description'], id).toBeTruthy()
  }
})
it('finds translated tool names without losing English search', () => {
  for (const term of ['रंग उलटें', 'Invert'])
    expect(searchOperations(term, (key) => hi[key]).some((op) => op.id === 'invert-image')).toBe(true)
})
