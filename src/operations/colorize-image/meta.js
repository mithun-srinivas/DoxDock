export default {
  id: 'colorize-image',
  name: 'Colorize Image',
  description: 'Colorize black-and-white or grayscale photos with a local AI model – no upload, runs entirely in your browser.',
  category: 'image',
  icon: 'palette',
  order: 30,
  notes: 'Uses a bundled ONNX colorization model via ONNX Runtime Web. The model runs locally with WebGPU acceleration when available, falling back to WASM. Nothing is uploaded – processing happens entirely on your device, even offline.',
}
