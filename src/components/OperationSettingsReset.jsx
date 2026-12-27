export default function OperationSettingsReset({ onReset }) {
  return (
    <div className="mt-4 flex justify-end border-t border-slate-200 pt-3 dark:border-slate-700">
      <button
        type="button"
        onClick={onReset}
        className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-brand-600 hover:underline dark:text-slate-400"
      >
        Reset options to defaults
      </button>
    </div>
  )
}
