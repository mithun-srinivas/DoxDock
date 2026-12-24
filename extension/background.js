// DoxDock Chrome extension (Manifest V3) background service worker.
//
// Clicking the toolbar icon opens the full DoxDock app in a new tab, served
// entirely from inside the extension (chrome-extension://<id>/index.html).
// No network, no Vercel, nothing loaded from a remote origin.
chrome.action.onClicked.addListener(async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('index.html') })
})

const actions = {
  'compress-pdf': ['Compress PDF', ['pdf']],
  'pdf-to-images': ['Convert PDF to images', ['pdf']],
  'compress-image': ['Compress image', ['png', 'jpg', 'jpeg', 'webp']],
  'convert-image': ['Convert image', ['png', 'jpg', 'jpeg', 'webp']],
}

function patterns(extensions) {
  return extensions.flatMap((ext) =>
    [ext, ext.toUpperCase()].flatMap((suffix) => ['*://*/*.' + suffix, '*://*/*.' + suffix + '?*']),
  )
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll()
  const contexts = ['image', 'link']
  const id = 'open-doxdock'
  const extensions = [...new Set(Object.values(actions).flatMap(([, types]) => types))]
  chrome.contextMenus.create({
    id,
    title: 'Open in DoxDock',
    contexts,
    targetUrlPatterns: patterns(extensions),
  })
  for (const [menuId, [title, types]] of Object.entries(actions)) {
    chrome.contextMenus.create({
      id: menuId,
      parentId: id,
      title,
      contexts,
      targetUrlPatterns: patterns(types),
    })
  }
})

// Runs in the clicked frame's isolated world. Never download a cache miss.
// A page service worker could ignore only-if-cached, so skip fetch there.
async function readLocal(url, type) {
  const target = new URL(url)
  const limit = 16 * 1024 * 1024
  let blob
  if (target.origin === location.origin) {
    const response = navigator.serviceWorker?.controller
      ? await caches.match(url)
      : await fetch(url, {
          mode: 'same-origin',
          cache: 'only-if-cached',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
        }).catch(() => null)
    if (response?.status === 200 && Number(response.headers.get('content-length')) <= limit) {
      blob = await response.blob()
      if (blob.type.split(';')[0] !== type) return null
    }
  }
  // Already displayed, canvas-readable images may have bypassed the HTTP cache.
  if (!blob && type.startsWith('image/')) {
    const img = Array.from(document.images).find((i) => i.currentSrc === url && i.complete)
    if (!img?.naturalWidth || img.naturalWidth * img.naturalHeight > 16000000) return null
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    canvas.getContext('2d').drawImage(img, 0, 0)
    blob = await new Promise((resolve) => canvas.toBlob(resolve))
    type = 'image/png'
  }
  if (!blob?.size || blob.size > limit) return null
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
  const name = target.pathname.split('/').pop()
  return { name: type === 'image/png' ? name.replace(/\.[^.]+$/, '.png') : name, type, data }
}

const pending = new Map()
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = info.menuItemId
  if (!Object.hasOwn(actions, id)) return
  const [, types] = actions[id]
  const target = [info.srcUrl, info.linkUrl].find(
    (url) =>
      url && /^https?:/.test(url) && types.includes(new URL(url).pathname.split('.').pop().toLowerCase()),
  )
  if (!target) return
  const suffix = new URL(target).pathname.split('.').pop().toLowerCase()
  const type = suffix === 'pdf' ? 'application/pdf' : 'image/' + (suffix === 'jpg' ? 'jpeg' : suffix)
  const token = crypto.randomUUID()
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [info.frameId ?? 0] },
      func: readLocal,
      args: [target, type],
    })
    if (frame.result) {
      pending.set(token, frame.result)
      setTimeout(() => pending.delete(token), 30000)
    }
  } catch {
    // Restricted frames, unreadable images and evicted files use the picker.
  }
  await chrome.tabs.create({ url: chrome.runtime.getURL('index.html?open=' + token + '#/' + id) })
})

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== 'doxdock-open' || !sender.url?.startsWith(chrome.runtime.getURL('index.html?')))
    return
  const file = pending.get(message.token)
  pending.delete(message.token)
  reply(file ?? null)
})
