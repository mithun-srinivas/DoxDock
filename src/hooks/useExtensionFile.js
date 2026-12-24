import { useEffect, useRef, useState } from 'react'

export function useExtensionFile(onFile) {
  const [failed, setFailed] = useState(false)
  const handler = useRef(onFile)
  useEffect(() => {
    handler.current = onFile
  }, [onFile])
  useEffect(() => {
    if (location.protocol !== 'chrome-extension:') return
    const url = new URL(location.href)
    const token = url.searchParams.get('open')
    if (!token) return
    url.searchParams.delete('open')
    history.replaceState(history.state, '', url)
    window.chrome.runtime
      .sendMessage({ type: 'doxdock-open', token })
      .then((payload) => {
        if (!payload) throw new Error()
        const bytes = Uint8Array.from(atob(payload.data), (ch) => ch.charCodeAt(0))
        handler.current(new File([bytes], payload.name, { type: payload.type }))
      })
      .catch(() => setFailed(true))
  }, [])
  return failed
}
