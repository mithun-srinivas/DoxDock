// @vitest-environment jsdom
import { it, expect, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import LanguageProvider from './LanguageProvider.jsx'
import { useLanguage } from './context.js'
import hi from './hi.js'
import en from './en.js'

function Sample() {
  const { t, setLocale } = useLanguage()
  return <button onClick={() => setLocale('en')}>{t('hero')}</button>
}
it('detects Hindi and persists a live switch to English', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  const language = vi.spyOn(navigator, 'language', 'get').mockReturnValue('hi-IN')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    root.render(
      <LanguageProvider>
        <Sample />
      </LanguageProvider>,
    )
    await vi.waitFor(() => expect(host.textContent).toBe(hi.hero))
    host.firstChild.click()
    await vi.waitFor(() => expect(host.textContent).toBe(en.hero))
    expect(localStorage.setItem).toHaveBeenCalledWith('doxdock:language', '"en"')
    expect(document.documentElement.lang).toBe('en')
  } finally {
    root.unmount()
    language.mockRestore()
    vi.unstubAllGlobals()
  }
})
