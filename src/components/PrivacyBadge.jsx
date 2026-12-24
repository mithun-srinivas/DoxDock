import { useLanguage } from '../i18n/context.js'
import Icon from './Icon.jsx'

// Honest, always-visible reassurance. This is the whole reason DoxDock exists.
export default function PrivacyBadge({ compact = false }) {
  const { t } = useLanguage()
  return (
    <div
      className="inline-flex items-center gap-2 rounded-full border border-green-200 bg-green-50 px-3 py-1 text-sm font-medium text-green-700 dark:border-green-800/60 dark:bg-green-900/20 dark:text-green-300"
      title={t('privacy')}
    >
      <Icon name="shieldCheck" className="h-4 w-4" />
      {compact ? (
        <span>{t('local')}</span>
      ) : (
        <span>{t('private')}</span>
      )}
    </div>
  )
}
