import * as ort from 'onnxruntime-web/webgpu'
import { decode, dimsOf, canvasToBlob } from '../../lib/imageCanvas.js'
import { outName } from '../../lib/imageFormat.js'

ort.env.wasm.wasmPaths = {
  mjs: '/ort/ort-wasm-simd-threaded.jsep.mjs',
  wasm: '/ort/ort-wasm-simd-threaded.jsep.wasm',
}
ort.env.wasm.numThreads = 1
ort.env.wasm.proxy = false

const MODEL_URL = '/models/colorize/ddcolor-tiny-fp16.onnx'
const MODEL_SIZE = 512

let _session = null

async function getSession() {
  if (!_session) {
    const modelResponse = await fetch(MODEL_URL)
    if (!modelResponse.ok) throw new Error(`Model fetch failed: ${modelResponse.status}`)
    const modelBuffer = await modelResponse.arrayBuffer()
    const providers = typeof navigator !== 'undefined' && navigator.gpu ? ['webgpu', 'wasm'] : ['wasm']
    _session = await ort.InferenceSession.create(modelBuffer, { executionProviders: providers })
  }
  return _session
}

// sRGB (0..255) -> CIELAB L (0..100)
function rgbToL(r, g, b) {
  const sr = r / 255
  const sg = g / 255
  const sb = b / 255
  const lr = sr > 0.04045 ? Math.pow((sr + 0.055) / 1.055, 2.4) : sr / 12.92
  const lg = sg > 0.04045 ? Math.pow((sg + 0.055) / 1.055, 2.4) : sg / 12.92
  const lb = sb > 0.04045 ? Math.pow((sb + 0.055) / 1.055, 2.4) : sb / 12.92
  const y = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
  const fy = y > 0.008856 ? Math.cbrt(y) : 7.787 * y + 16 / 116
  return 116 * fy - 16
}

// CIELAB (L 0..100, a/b -128..127) -> sRGB [0..255]
function labToRgb(L, a, b) {
  const fy = (L + 16) / 116
  const fx = a / 500 + fy
  const fz = fy - b / 200
  const inv = (t) => (t * t * t > 0.008856 ? t * t * t : (t - 16 / 116) / 7.787)
  const x = 0.95047 * inv(fx)
  const y = 1.0 * inv(fy)
  const z = 1.08883 * inv(fz)
  const lr = 3.2406 * x - 1.5372 * y - 0.4986 * z
  const lg = -0.9689 * x + 1.8758 * y + 0.0415 * z
  const lb = 0.0557 * x - 0.204 * y + 1.057 * z
  const gamma = (c) => (c > 0.0031308 ? 1.055 * Math.pow(c, 1 / 2.4) - 0.055 : 12.92 * c)
  return [
    Math.max(0, Math.min(255, Math.round(gamma(Math.max(0, lr)) * 255))),
    Math.max(0, Math.min(255, Math.round(gamma(Math.max(0, lg)) * 255))),
    Math.max(0, Math.min(255, Math.round(gamma(Math.max(0, lb)) * 255))),
  ]
}

function imageToTensor(imgData, size) {
  const { data } = imgData
  const plane = size * size
  const tensor = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i++) {
    const s = i * 4
    const gray = (0.299 * data[s] + 0.587 * data[s + 1] + 0.114 * data[s + 2]) / 255
    tensor[i] = gray
    tensor[plane + i] = gray
    tensor[2 * plane + i] = gray
  }
  return new ort.Tensor('float32', tensor, [1, 3, size, size])
}

function blendLabToCanvas(origCanvas, abTensor, size) {
  const w = origCanvas.width
  const h = origCanvas.height
  const origCtx = origCanvas.getContext('2d')
  const origData = origCtx.getImageData(0, 0, w, h)
  const out = origCtx.createImageData(w, h)
  const ab = abTensor.data
  const plane = size * size

  for (let y = 0; y < h; y++) {
    const sy = Math.min(size - 1, Math.floor((y * size) / h))
    const rowOff = sy * size
    for (let x = 0; x < w; x++) {
      const sx = Math.min(size - 1, Math.floor((x * size) / w))
      const ai = rowOff + sx
      const a = ab[ai]
      const b = ab[plane + ai]

      const d = (y * w + x) * 4
      const L = rgbToL(origData.data[d], origData.data[d + 1], origData.data[d + 2])
      const [r, g, bl] = labToRgb(L, a, b)
      out.data[d] = r
      out.data[d + 1] = g
      out.data[d + 2] = bl
      out.data[d + 3] = origData.data[d + 3]
    }
  }

  const outCanvas = document.createElement('canvas')
  outCanvas.width = w
  outCanvas.height = h
  outCanvas.getContext('2d').putImageData(out, 0, 0)
  return outCanvas
}

export async function colorizeImages(files, onProgress) {
  onProgress?.({ value: 5, message: 'Loading colorization model…' })
  const session = await getSession()
  const inputName = session.inputNames[0]
  const outputName = session.outputNames[0]

  const results = []
  for (let idx = 0; idx < files.length; idx++) {
    const file = files[idx]
    const base = 10 + Math.round((idx / files.length) * 85)
    onProgress?.({ value: base, message: `Colorizing ${idx + 1} of ${files.length}…` })

    const img = await decode(file)
    const { width, height } = dimsOf(img)

    const origCanvas = document.createElement('canvas')
    origCanvas.width = width
    origCanvas.height = height
    origCanvas.getContext('2d').drawImage(img, 0, 0, width, height)

    const inputCanvas = document.createElement('canvas')
    inputCanvas.width = MODEL_SIZE
    inputCanvas.height = MODEL_SIZE
    const inCtx = inputCanvas.getContext('2d')
    inCtx.drawImage(img, 0, 0, MODEL_SIZE, MODEL_SIZE)

    const inputTensor = imageToTensor(inCtx.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE), MODEL_SIZE)
    const outputs = await session.run({ [inputName]: inputTensor })
    const outCanvas = blendLabToCanvas(origCanvas, outputs[outputName], MODEL_SIZE)

    const blob = await canvasToBlob(outCanvas, 'image/png')
    results.push({
      name: outName(file.name, 'png'),
      blob,
      url: URL.createObjectURL(blob),
      originalUrl: URL.createObjectURL(file),
    })
  }

  onProgress?.({ value: 100, message: 'Done' })
  return results
}
