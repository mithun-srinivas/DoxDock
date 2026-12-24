import { createContext, useEffect, useContext } from 'react'
import { matchesAccept } from './accept.js'

export const SharedFile = createContext(null)

export function suggestedTools(file) {
  if (!file?.size) return []
  const unknown = !file.type || file.type === 'application/octet-stream'
  if (matchesAccept(file, unknown ? '.pdf' : 'application/pdf')) return ['compress-pdf', 'pdf-to-images']
  if (matchesAccept(file, unknown ? '.jpg,.jpeg,.png,.webp' : 'image/jpeg,image/png,image/webp'))
    return ['compress-image', 'convert-image']
  return []
}

// Start exactly once, even when StrictMode remounts the picker.
export function receiveShare() {
  const url = new URL(location.href)
  if (!url.searchParams.has('share')) return null
  const token = url.searchParams.get('share')
  url.searchParams.delete('share')
  history.replaceState(history.state, '', url)
  return new Promise((resolve) => {
    const worker = navigator.serviceWorker?.controller
    if (!worker || token === 'invalid') return resolve(null)
    const { port1, port2 } = new MessageChannel()
    const finish = (file) => {
      clearTimeout(timer)
      port1.close()
      resolve(file)
    }
    const timer = setTimeout(() => finish(null), 5000)
    port1.onmessage = (e) => finish(e.data)
    worker.postMessage({ type: 'claim-share', token }, [port2])
  }).catch(() => null)
}

export function useSharedFile(handleFiles) {
  const handoff = useContext(SharedFile)
  useEffect(() => {
    const file = handoff?.take()
    if (file) handleFiles([file])
  }, [handoff, handleFiles])
}
