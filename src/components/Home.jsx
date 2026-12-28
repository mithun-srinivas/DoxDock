
import { useLanguage } from '../i18n/context.js'
import Icon from './Icon.jsx'
import PrivacyBadge from './PrivacyBadge.jsx'
import { groupedOperations, operations } from '../registry/registry.js'
import { useRecentFiles } from '../hooks/useRecentFiles.js'
import { formatBytes } from '../lib/format.js'

// Reusable tool card with separate open and favorite buttons.
function ToolCard({ op, onSelect, isFavorite, onToggleFavorite, t }) {
  const translatedName = t(`${op.id}.name`, op.name)

  return (
    <div className="card flex items-start gap-2 p-3 transition-colors hover:border-brand-400 hover:bg-brand-50/50 dark:hover:border-brand-500/50 dark:hover:bg-brand-900/10">
      <button
        type="button"
        onClick={() => onSelect(op.id)}
        className="group flex min-w-0 flex-1 items-start gap-3 rounded-lg p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 transition-colors group-hover:bg-brand-100 dark:bg-brand-900/40 dark:text-brand-300">
          <Icon name={op.icon} className="h-5 w-5" />
        </span>

        <span className="min-w-0">
          <span className="block font-medium text-slate-800 dark:text-slate-100">
            {translatedName}
          </span>
          <span className="mt-0.5 block text-sm text-slate-500 dark:text-slate-400">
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
    </div>
  )
}

// Landing page shown on first load.
export default function Home({
  onSelect,
  onOpenPalette,
  onOpenRecent,
  favorites = [],
  onToggleFavorite,
}) {
  const { t } = useLanguage()
  const groups = groupedOperations()
  const savedFavorites = Array.isArray(favorites) ? favorites : []

  const favoriteOperations = operations.filter((op) =>
    savedFavorites.includes(op.id)
  )

  const {
    enabled,
    files,
    loading,
    error,
    toggleEnabled,
    removeFile,
    clearHistory,
  } = useRecentFiles()

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="pt-2">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-brand-600 dark:text-brand-300">
          {t('tag')} {'·'} {operations.length} {t('count')}
        </p>

        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
          {t('hero')}
        </h1>

        <p className="mt-3 max-w-2xl text-base text-slate-600 dark:text-slate-300">
          {t('intro')}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <PrivacyBadge />

          <button
            type="button"
            onClick={onOpenPalette}
            className="btn-secondary"
          >
            <Icon name="search" className="h-4 w-4" />
            {t('search')}
            <kbd className="ml-1 rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 dark:border-slate-600">
              ⌘K
            </kbd>
          </button>

          <a
            href="ideology.html"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost"
          >
            <Icon name="shieldCheck" className="h-4 w-4 text-brand-500" />
            {t('why')}
          </a>
        </div>
      </section>

      {/* Favorites */}
      {favoriteOperations.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <Icon name="star" className="h-4 w-4 text-amber-500" />
            Favorites
          </h2>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {favoriteOperations.map((op) => (
              <ToolCard
                key={op.id}
                op={op}
                onSelect={onSelect}
                isFavorite={true}
                onToggleFavorite={onToggleFavorite}
                t={t}
              />
            ))}
          </div>
        </section>
      )}

      {/* Recent files */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900/50 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('recentFiles.title', 'Recent files')}
            </h2>

            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t('recentFiles.subtitle', 'Quickly reopen files you recently worked on.')}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={t('recentFiles.title', 'Recent files history')}
            onClick={() => toggleEnabled(!enabled)}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${enabled
                ? 'bg-brand-600'
                : 'bg-slate-300 dark:bg-slate-600'
              }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
            />
          </button>
        </div>

        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
          <div className="flex items-start gap-2">
            <Icon name="shieldCheck" className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-500" />
            <p>
              {t(
                'recentFiles.privacy',
                'Your files stay on this device in your browser storage. Nothing is uploaded to our servers. You can clear your history anytime.',
              )}
            </p>
          </div>
        </div>

        {enabled && (
          <div className="mt-4">
            {loading && (
              <p className="py-4 text-sm text-slate-500 dark:text-slate-400">
                {t('recentFiles.loading', 'Loading recent files...')}
              </p>
            )}

            {error && (
              <p role="alert" className="py-3 text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            {!loading && files.length === 0 && !error && (
              <p className="py-5 text-center text-sm text-slate-500 dark:text-slate-400">
                {t(
                  'recentFiles.empty',
                  'No recent files yet. Files will appear here after you use a supported tool.',
                )}
              </p>
            )}

            {files.length > 0 && (
              <>
                <div className="space-y-2">
                  {files.map((record) => {
                    const operation = operations.find(
                      (op) => op.id === record.operationId,
                    )

                    return (
                      <div
                        key={record.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                            {record.name}
                          </p>

                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {formatBytes(record.size)}
                            {' · '}
                            {operation
                              ? t(`${operation.id}.name`, operation.name)
                              : record.operationId}
                            {' · '}
                            {new Date(record.lastOpened).toLocaleString()}
                          </p>
                        </div>

                        <div className="flex flex-shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={!operation || !record.file}
                            onClick={() =>
                              onOpenRecent?.(record.operationId, record.file)
                            }
                            className="btn-secondary text-sm disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {t('recentFiles.open', 'Open')}
                          </button>

                          <button
                            type="button"
                            onClick={() => removeFile(record.id)}
                            aria-label={`${t('recentFiles.remove', 'Remove')} ${record.name}`}
                            title={t('recentFiles.remove', 'Remove')}
                            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                          >
                            <Icon name="trash" className="h-4 w-4" />
                          
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="btn-ghost text-sm text-red-600 hover:text-red-700 dark:text-red-400"
                  >
                    <Icon name="trash" className="h-4 w-4" />
                    {t('recentFiles.clear', 'Clear history')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Tool groups */}
      {groups.map((group) => (
        <section key={group.id}>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <Icon name={group.icon} className="h-4 w-4" />
            {t(group.id, group.label)}
          </h2>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {group.ops.map((op) => (
              <ToolCard
                key={op.id}
                op={op}
                onSelect={onSelect}
                isFavorite={savedFavorites.includes(op.id)}
                onToggleFavorite={onToggleFavorite}
                t={t}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
