import { createContext, useContext } from 'react'
import en from './en.js'

export const Language = createContext({ locale: 'en', t: (key, fallback) => en[key] ?? fallback ?? key })
export const useLanguage = () => useContext(Language)
