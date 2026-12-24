import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import config from '../../playwright.config.mjs'
import { expect, it, vi } from 'vitest'

it('allows only a same-origin window to claim a shared file once', async () => {
  const location = new URL(config.use.baseURL)
  const scope = location.href
  const other = new URL(scope)
  other.port = String(Number(location.port) + 1)
  const handlers = {}
  const self = {
    location,
    registration: { scope },
    addEventListener(type, handler) {
      handlers[type] = handler
    },
  }
  const script = readFileSync(new URL('../../public/share-target.js', import.meta.url), 'utf8')
  runInNewContext(script, { self, URL, Response, File, crypto, setTimeout, clearTimeout })

  const form = new FormData()
  form.append('file', new File(['sample'], 'sample.pdf', { type: 'application/pdf' }))
  let response, done
  handlers.fetch({
    request: new Request(scope + 'share', { method: 'POST', body: form }),
    waitUntil(promise) {
      done = promise
    },
    respondWith(promise) {
      response = promise
    },
  })
  const redirect = await response
  expect(redirect.status).toBe(303)
  const token = new URL(redirect.headers.get('location')).searchParams.get('share')
  const port = { postMessage: vi.fn() }
  const event = {
    data: { type: 'claim-share', token },
    origin: location.origin,
    source: { type: 'window' },
    ports: [port],
  }
  handlers.message({ ...event, origin: other.origin })
  handlers.message({ ...event, source: { type: 'worker' } })
  handlers.message({ ...event, data: { type: 'claim-share', token: 'constructor' } })
  expect(port.postMessage).not.toHaveBeenCalled()

  handlers.message(event)
  await done
  expect(port.postMessage.mock.calls[0][0].name).toBe('sample.pdf')
  handlers.message(event)
  expect(port.postMessage).toHaveBeenLastCalledWith(null)
})
