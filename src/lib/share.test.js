import { it, expect } from 'vitest'
import { suggestedTools } from './share.js'
import { getOperation } from '../registry/registry.js'
it('suggests registered tools for PDFs and supported images', () => {
  for (const type of ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']) {
    const tools = suggestedTools({ type, size: 12 })
    expect(tools).toHaveLength(2)
    for (const id of tools)
      expect(getOperation(id).category).toBe(type.split('/')[0] === 'image' ? 'image' : 'pdf')
  }
  expect(suggestedTools({ name: 'scan.PDF', size: 1 })).toContain('compress-pdf')
})
it('rejects empty, expired and unsupported shares', () => {
  for (const file of [null, { size: 0, type: 'image/png' }, { name: 'fake.pdf', size: 1, type: 'text/html' }])
    expect(suggestedTools(file)).toEqual([])
})
