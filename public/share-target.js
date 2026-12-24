// Imported by Workbox. Keep the POST alive until the redirected page claims
// its file, or discard it after a short timeout. Never write files to disk.
const shares = new Map()
self.addEventListener('fetch', (event) => {
  const { request } = event
  const endpoint = new URL('share', self.registration.scope)
  if (request.method !== 'POST' || request.url !== endpoint.href) return
  const target = new URL(self.registration.scope)
  const token = crypto.randomUUID()
  const response = request
    .formData()
    .then((data) => {
      const files = data.getAll('file')
      if (files.length !== 1 || !(files[0] instanceof File) || !files[0].size) throw new Error()
      const done = new Promise((resolve) => {
        const timer = setTimeout(() => {
          shares.delete(token)
          resolve()
        }, 60000)
        shares.set(token, (port) => {
          clearTimeout(timer)
          shares.delete(token)
          port.postMessage(files[0])
          resolve()
        })
      })
      target.searchParams.set('share', token)
      return { done }
    })
    .catch(() => {
      target.searchParams.set('share', 'invalid')
      return {}
    })
  event.waitUntil(response.then(({ done }) => done))
  event.respondWith(response.then(() => Response.redirect(target, 303)))
})
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'claim-share' || !event.ports[0]) return
  const claim = shares.get(event.data.token)
  if (claim) claim(event.ports[0])
  else event.ports[0].postMessage(null)
})
