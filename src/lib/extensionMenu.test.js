import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import config from '../../playwright.config.mjs'
import { getOperation } from '../registry/registry.js'

let installed, click, claim
const menu = vi.fn()
const open = vi.fn()
const executeScript = vi.fn(({ func, args }) => func(...args).then((result) => [{ result }]))
const { origin } = new URL(config.use.baseURL)
const page = 'chrome-extension://test/index.html'
beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubGlobal('chrome', {
    action: { onClicked: { addListener: vi.fn() } },
    runtime: {
      getURL: (path) => 'chrome-extension://test/' + path,
      onInstalled: { addListener: (fn) => (installed = fn) },
      onMessage: { addListener: (fn) => (claim = fn) },
    },
    tabs: { create: open },
    contextMenus: { removeAll: vi.fn(), create: menu, onClicked: { addListener: (fn) => (click = fn) } },
    scripting: { executeScript },
  })
  vi.stubGlobal('location', { origin })
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(null))
  await import('../../extension/background.js')
})
afterEach(() => vi.unstubAllGlobals())
it('limits menus to supported types and registered tools', async () => {
  await installed()
  expect(menu).toHaveBeenCalledTimes(5)
  for (const [entry] of menu.mock.calls.slice(1)) {
    expect(getOperation(entry.id)).toBeTruthy()
    expect(entry.targetUrlPatterns).not.toContain('*://*/*')
  }
  await click({ menuItemId: 'compress-pdf', linkUrl: origin + '/bad.txt' }, { id: 1 })
  expect(open).not.toHaveBeenCalled()
})
it('uses cache-only reads and opens the picker on a miss', async () => {
  await click({ menuItemId: 'compress-pdf', linkUrl: origin + '/a.PDF?v=1' }, { id: 1 })
  expect(fetch).toHaveBeenCalledWith(
    origin + '/a.PDF?v=1',
    expect.objectContaining({ cache: 'only-if-cached', mode: 'same-origin', redirect: 'error' }),
  )
  expect(open.mock.calls[0][0].url).toMatch(/#\/compress-pdf$/)
})
it('never fetches remote links or requests controlled by another service worker', async () => {
  vi.stubGlobal('navigator', { serviceWorker: { controller: {} } })
  vi.stubGlobal('caches', { match: vi.fn() })
  const other = new URL('/b.pdf', origin)
  other.port = String(Number(other.port) + 1)
  expect(other.origin).not.toBe(origin)
  for (const url of [origin + '/a.pdf', other.href]) {
    await click({ menuItemId: 'pdf-to-images', linkUrl: url }, { id: 1 })
  }
  expect(fetch).not.toHaveBeenCalled()
  expect(caches.match).toHaveBeenCalledTimes(1)
})
it('hands the selected image to the extension tab only once', async () => {
  const file = { name: 'photo.jpg', type: 'image/jpeg', data: 'YQ==' }
  executeScript.mockResolvedValueOnce([{ result: file }])
  await click({ menuItemId: 'convert-image', srcUrl: origin + '/photo.jpg' }, { id: 2 })
  const { url } = open.mock.calls[0][0]
  const message = { type: 'doxdock-open', token: new URL(url).searchParams.get('open') }
  const reply = vi.fn()
  claim(message, { url: origin }, reply)
  expect(reply).not.toHaveBeenCalled()
  expect(url.startsWith(page)).toBe(true)
  claim(message, { url }, reply)
  claim(message, { url }, reply)
  expect(reply.mock.calls).toEqual([[file], [null]])
})
