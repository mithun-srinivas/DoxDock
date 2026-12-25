import { useState } from 'react'
import Note from './Note.jsx'
import Progress from './Progress.jsx'

export function JobStatus({ job }) {
  return (
    <>
      {job.progress && <Progress {...job.progress} />}
      {job.error && <Note type="error">{job.error}</Note>}
    </>
  )
}

export function CopyButton({ value, children = 'Copy' }) {
  const [status, setStatus] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setStatus('Copied')
    } catch {
      setStatus('Clipboard unavailable. Select and copy the text manually.')
    }
  }
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2 text-sm">
      <button className="btn-secondary max-w-full break-all" type="button" onClick={copy}>
        {children}
      </button>
      <span role="status">{status}</span>
    </span>
  )
}

export function Details({ entries }) {
  return (
    <div className="card overflow-hidden">
      <table className="w-full table-fixed text-left text-sm">
        <tbody>
          {entries.map(([key, value]) => (
            <tr key={key} className="border-b border-slate-200 last:border-0 dark:border-slate-700">
              <th scope="row" className="w-2/5 break-words p-3 font-medium">
                {key}
              </th>
              <td className="break-words p-3">{String(value ?? '—')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function ToolFields({ fields, values, onChange }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {Object.entries(fields).map(([key, { label, type = 'number', choices, min, max, step, show }]) => {
        if (show && !show(values)) return null
        const value = values[key]
        const change = (event) => {
          const input = event.target
          const next =
            type === 'checkbox'
              ? input.checked
              : !choices && (type === 'number' || type === 'range') && input.value !== ''
                ? Number(input.value)
                : input.value
          onChange({ ...values, [key]: next })
        }
        return (
          <label key={key} className="field-label min-w-0 space-y-1">
            <span>
              {label}
              {type === 'range' && ' · ' + value}
            </span>
            {choices ? (
              <select className="field-input" value={value} onChange={change}>
                {Object.entries(choices).map(([id, title]) => (
                  <option value={id} key={id}>
                    {title}
                  </option>
                ))}
              </select>
            ) : type === 'checkbox' ? (
              <input className="ml-3 accent-brand-600" type="checkbox" checked={value} onChange={change} />
            ) : (
              <input
                className={
                  type === 'color'
                    ? 'field-input h-10 cursor-pointer !p-1'
                    : type === 'range'
                      ? 'block w-full accent-brand-600'
                      : 'field-input'
                }
                type={type}
                min={min}
                max={max}
                step={step}
                value={value}
                onChange={change}
                maxLength={type === 'text' ? 250 : undefined}
              />
            )}
          </label>
        )
      })}
    </div>
  )
}
