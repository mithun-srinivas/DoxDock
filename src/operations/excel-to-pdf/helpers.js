import { baseName } from '../../lib/format.js'

const EXTENSIONS = /\.(xlsx|xlsm|ods)$/i

/** Run one request in its own worker. Aborting the signal stops the worker at once. */
function runInWorker(request, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./excel.worker.js', import.meta.url), { type: 'module' })
    const stop = () => {
      worker.terminate()
      signal?.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      stop()
      reject(new Error('Cancelled.'))
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort)

    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        onProgress?.(data.value, data.message)
        return
      }
      stop()
      if (data.type === 'done') resolve(data.result)
      else reject(new Error(data.message))
    }
    worker.onerror = (event) => {
      event.preventDefault()
      stop()
      reject(new Error(event.message || 'The spreadsheet converter stopped unexpectedly.'))
    }
    worker.postMessage(request)
  })
}

function checkName(file) {
  if (!EXTENSIONS.test(file?.name || '')) {
    throw new Error('Please choose an .xlsx, .xlsm or .ods spreadsheet.')
  }
}

/** @returns {Promise<{name:string, hidden:boolean}[]>} */
export async function listSheets(file, signal) {
  checkName(file)
  return runInWorker({ type: 'list', file }, null, signal)
}

/**
 * @param {File} file
 * @param {{sheets:string[], orientation:string, pageSize:string, scale:string|number, headerRows:string|number}} options
 * @param {(value:number, message:string)=>void} onProgress
 * @param {AbortSignal} signal
 * @returns {Promise<{blob:Blob, filename:string, pages:number, notices:string[]}>}
 */
export async function excelToPdf(file, options, onProgress, signal) {
  checkName(file)
  const result = await runInWorker({ type: 'convert', file, options }, onProgress, signal)
  return { ...result, filename: `${baseName(file.name)}.pdf` }
}
