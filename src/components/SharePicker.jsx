import { useState } from 'react'
import { suggestedTools } from '../lib/share.js'
import { getOperation } from '../registry/registry.js'
import Dropzone from './Dropzone.jsx'

export default function SharePicker({ received, onChoose, onCancel }) {
  const [file, setFile] = useState(received)
  const tools = suggestedTools(file)
  return (
    <section className="card space-y-4 p-6">
      <h1 className="text-xl font-bold">Open a shared file</h1>
      {tools.length ? (
        <>
          <p className="break-all">{file.name}</p>
          <p>Choose a tool. Your file stays on this device.</p>
          <div className="flex flex-wrap gap-3">
            {tools.map((id) => (
              <button className="btn-primary" key={id} onClick={() => onChoose(id, file)}>
                {getOperation(id).name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p role="alert">
            Couldn’t open this share. Choose one PDF, JPEG, PNG or WebP file from your device.
          </p>
          <Dropzone
            multiple={false}
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onFiles={(files) => setFile(files[0])}
          />
        </>
      )}
      <button className="btn-secondary" onClick={onCancel}>
        Cancel
      </button>
    </section>
  )
}
