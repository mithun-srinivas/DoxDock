import { useLanguage } from '../i18n/context.js'
import Icon from './Icon.jsx'
import PrivacyBadge from './PrivacyBadge.jsx'
import { groupedOperations, operations } from '../registry/registry.js'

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
  favorites = [],
  onToggleFavorite,
}) {
  const { t } = useLanguage()
  const groups = groupedOperations()
  const savedFavorites = Array.isArray(favorites) ? favorites : []
  const favoriteOperations = operations.filter((op) =>
    savedFavorites.includes(op.id)
  )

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
          <button type="button" onClick={onOpenPalette} className="btn-secondary">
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
