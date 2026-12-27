import { useCallback, useEffect, useMemo } from 'react'
import { useLocalStorage } from './useLocalStorage.js'

const STORAGE_PREFIX = 'doxdock:operation-settings:'

/**
 * Persist an operation's options without ever persisting its selected files or results.
 * Validators are keyed by setting name; missing or invalid values use the current defaults.
 */
export function sanitizeOperationSettings(stored, defaults, validators = {}) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return defaults

  return Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => {
      const value = stored[key]
      const valid = Object.prototype.hasOwnProperty.call(stored, key) &&
        (!validators[key] || validators[key](value))
      return [key, valid ? value : fallback]
    }),
  )
}

export function useOperationSettings(operation, defaults, validators = {}) {
  const key = STORAGE_PREFIX + operation
  const [stored, setStored, resetStored] = useLocalStorage(key, defaults)
  const settings = useMemo(
    () => sanitizeOperationSettings(stored, defaults, validators),
    [stored, defaults, validators],
  )

  useEffect(() => {
    if (JSON.stringify(stored) !== JSON.stringify(settings)) setStored(settings)
  }, [stored, settings, setStored])

  const updateSettings = useCallback((updates) => {
    setStored((current) => ({
      ...sanitizeOperationSettings(current, defaults, validators),
      ...Object.fromEntries(
        Object.entries(updates).filter(([name, value]) =>
          Object.prototype.hasOwnProperty.call(defaults, name) &&
          (!validators[name] || validators[name](value)),
        ),
      ),
    }))
  }, [defaults, validators, setStored])

  const resetSettings = useCallback(() => resetStored(), [resetStored])

  return [settings, updateSettings, resetSettings]
}

export const isNumberBetween = (min, max) => (value) =>
  (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
  Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max

export const isOneOf = (...allowed) => (value) => allowed.includes(value)
