import { decode, dimsOf } from '../../lib/imageCanvas.js'

const MAX_IMAGES = 20
const MAX_DIMENSION = 800
const MIN_DELAY = 50
const MAX_DELAY = 2000

export function validateGifOptions(files, opts = {}) {
  if (!Array.isArray(files) || files.length < 2) {
    throw new Error('Add at least two images to create an animated GIF.')
  }

  if (files.length > MAX_IMAGES) {
    throw new Error(`You can use up to ${MAX_IMAGES} images at once.`)
  }

  const delay = Number(opts?.delay ?? 100)

  if (!Number.isInteger(delay) || delay < MIN_DELAY || delay > MAX_DELAY || delay % 10 !== 0) {
    throw new Error(`Frame delay must be between ${MIN_DELAY} and ${MAX_DELAY} ms, in increments of 10 ms.`)
  }

  return {
    delay,
    looped: opts?.looped !== false,
  }
}

export function getGifOutputDimensions(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('The selected image has invalid dimensions.')
  }

  const longestSide = Math.max(width, height)

  const scale = Math.min(1, MAX_DIMENSION / longestSide)

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function drawFrame(ctx, canvas, bitmap) {
  const { width, height } = dimsOf(bitmap)
  const scale = Math.min(canvas.width / width, canvas.height / height)
  const drawWidth = width * scale
  const drawHeight = height * scale
  const x = (canvas.width - drawWidth) / 2
  const y = (canvas.height - drawHeight) / 2

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, x, y, drawWidth, drawHeight)

  return ctx.getImageData(0, 0, canvas.width, canvas.height).data
}

function createWorkerRequest(worker) {
  let pending = null

  worker.onmessage = (event) => {
    const response = event.data || {}

    if (!pending) return

    if (response.type === 'error') {
      const reject = pending.reject
      pending = null
      reject(new Error(response.message || 'GIF encoding failed.'))
      return
    }

    if (response.type === pending.expected) {
      const resolve = pending.resolve
      pending = null
      resolve(response)
    }
  }

  worker.onerror = (event) => {
    event.preventDefault()
    if (!pending) return

    const reject = pending.reject
    pending = null
    reject(new Error(event.message || 'The GIF encoding worker failed.'))
  }

  worker.onmessageerror = () => {
    if (!pending) return

    const reject = pending.reject
    pending = null
    reject(new Error('Could not read a response from the GIF worker.'))
  }

  return (type, data, expected, transfer = []) =>
    new Promise((resolve, reject) => {
      if (pending) {
        reject(new Error('The GIF worker already has a pending request.'))
        return
      }

      pending = { resolve, reject, expected }

      try {
        worker.postMessage({ type, data }, transfer)
      } catch (error) {
        pending = null
        reject(error)
      }
    })
}

/**
 * Create an animated GIF from an ordered list of image files.
 *
 * @param {File[]} files
 * @param {{delay?:number, looped?:boolean}} opts
 * @param {(value:number, message:string)=>void} onProgress
 */
export async function createGif(files, opts, onProgress) {
  const options = validateGifOptions(files, opts)

  let firstBitmap = null
  let worker = null

  try {
    onProgress?.(0.02, 'Loading first image...')

    firstBitmap = await decode(files[0])

    const firstDimensions = dimsOf(firstBitmap)

    if (!firstDimensions.width || !firstDimensions.height) {
      throw new Error(`Could not determine the dimensions of ${files[0].name}.`)
    }

    const dimensions = getGifOutputDimensions(firstDimensions.width, firstDimensions.height)

    const canvas = document.createElement('canvas')
    canvas.width = dimensions.width
    canvas.height = dimensions.height

    const ctx = canvas.getContext('2d', { willReadFrequently: true })

    if (!ctx) {
      throw new Error('Could not prepare the GIF canvas.')
    }

    worker = new Worker(new URL('./gif.worker.js', import.meta.url), {
      type: 'module',
    })

    const request = createWorkerRequest(worker)

    await request(
      'init',
      {
        width: canvas.width,
        height: canvas.height,
        looped: options.looped,
      },
      'ready',
    )

    for (let i = 0; i < files.length; i += 1) {
      onProgress?.(0.05 + (i / files.length) * 0.5, `Preparing image ${i + 1} of ${files.length}...`)

      let bitmap = null

      try {
        bitmap = i === 0 ? firstBitmap : await decode(files[i])

        if (i === 0) firstBitmap = null

        const imageDimensions = dimsOf(bitmap)

        if (!imageDimensions.width || !imageDimensions.height) {
          throw new Error(`Could not determine the dimensions of ${files[i].name}.`)
        }

        const pixels = drawFrame(ctx, canvas, bitmap)

        await request(
          'frame',
          {
            pixels,
            delay: options.delay,
          },
          'frame-done',
          [pixels.buffer],
        )
      } catch (error) {
        throw new Error(`Could not process "${files[i].name}": ${error?.message || String(error)}`, {
          cause: error,
        })
      } finally {
        bitmap?.close?.()
      }
    }

    onProgress?.(0.65, 'Encoding animated GIF...')

    const response = await request('finish', {}, 'done')

    if (!(response.blob instanceof Blob) || response.blob.size === 0) {
      throw new Error('The GIF encoder returned an empty result.')
    }

    onProgress?.(1, 'GIF created successfully.')

    return {
      blob: response.blob,
      filename: 'animation.gif',
      width: dimensions.width,
      height: dimensions.height,
      before: files.reduce((sum, file) => sum + (file.size || 0), 0),
      after: response.blob.size,
    }
  } finally {
    firstBitmap?.close?.()
    worker?.terminate()
  }
}
