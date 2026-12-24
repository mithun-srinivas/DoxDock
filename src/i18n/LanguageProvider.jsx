import { useEffect, useState } from 'react'
import { useLocalStorage } from '../hooks/useLocalStorage.js'
import { Language } from './context.js'
import en from './en.js'

const loaders = { hi: () => import('./hi.js') }
export default function LanguageProvider({ children }) {
  const [choice, setLocale] = useLocalStorage('doxdock:language', navigator.language.split('-')[0])
  const locale = Object.hasOwn(loaders, choice) ? choice : 'en'
  const [catalog, setCatalog] = useState(en)
  useEffect(() => {
    let current = true
    const load = loaders[locale]?.() ?? Promise.resolve({ default: en })
    load
      .then((module) => {
        if (current) {
          setCatalog(module.default)
          document.documentElement.lang = locale
        }
      })
      .catch(() => {
        if (current) setLocale('en')
      })
    return () => {
      current = false
    }
  }, [locale, setLocale])
  const t = (key, fallback) => catalog[key] ?? en[key] ?? fallback ?? key
  return <Language.Provider value={{ locale, setLocale, t }}>{children}</Language.Provider>
}
