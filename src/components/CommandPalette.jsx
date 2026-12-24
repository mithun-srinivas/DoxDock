import { useLanguage } from '../i18n/context.js'
import { useState, useEffect, useRef } from 'react'
import Icon from './Icon.jsx'
import { cx } from '../lib/format.js'
import { searchOperations } from '../registry/registry.js'

// Cmd/Ctrl+K command palette to jump between operations.
export default function CommandPalette({
  open,
  onClose,
  onSelect,
  favorites = [],
  onToggleFavorite,
}) {
  const { t } = useLanguage()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef(null)
  const results = searchOperations(query, t)
  const savedFavorites = Array.isArray(favorites) ? favorites : []

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)

    let tries = 0
    const focus = () => {
      const el = inputRef.current
      if (el) {
        el.focus()
        el.select?.()
      }
      if ((!el || document.activeElement !== el) && tries++ < 5) {
        setTimeout(focus, 30)
      }
    }
    focus()
  }, [open])

  useEffect(() => setActive(0), [query])

  if (!open) return null

  const choose = (op) => {
    if (!op) return
    onSelect(op.id)
    onClose()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, Math.max(results.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(results[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 pt-[15vh] backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 dark:border-slate-700">
          <Icon name="search" className="h-4 w-4 text-slate-400" />
          <input
            ref={inputRef}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('jump')}
            aria-label={t('jump')}
            className="w-full bg-transparent py-3.5 text-sm text-slate-900 outline-none ring-0 placeholder:text-slate-400 focus:outline-none focus:ring-0 focus-visible:ring-0 dark:text-slate-100"
          />
        </div>

        <ul className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-slate-500">
              {t('none')}
            </li>
          )}

          {results.map((op, i) => {
            const isFavorite = savedFavorites.includes(op.id)
            const translatedName = t(`${op.id}.name`, op.name)

            return (
              <li key={op.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(op)}
                  aria-current={i === active ? 'true' : undefined}
                  className={cx(
                    'flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                    i === active ? 'bg-brand-50 dark:bg-brand-900/30' : '',
                  )}
                >
                  <Icon
                    name={op.icon}
                    className="h-4 w-4 flex-shrink-0 text-brand-600 dark:text-brand-300"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                      {translatedName}
                    </span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {t(`${op.id}.description`, op.description)}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(op.id)}
                  aria-label={
                    isFavorite
                      ? `Remove ${translatedName} from favorites`
                      : `Add ${translatedName} to favorites`
                  }
                  aria-pressed={isFavorite}
                  title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:bg-slate-800"
                >
                  <Icon
                    name="star"
                    className={`h-5 w-5 ${isFavorite ? 'fill-current text-amber-500' : ''}`}
                  />
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
