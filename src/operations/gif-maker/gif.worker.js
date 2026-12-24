import { Encoder } from 'modern-gif'

let encoder = null

self.onmessage = async (event) => {
  const { type, data } = event.data || {}

  try {
    if (type === 'init') {
      encoder = new Encoder({
        width: data.width,
        height: data.height,
        looped: data.looped,
        loopCount: 0,
        dither: 'floyd-steinberg',
      })

      self.postMessage({ type: 'ready' })
      return
    }

    if (type === 'frame') {
      if (!encoder) {
        throw new Error('The GIF encoder has not been initialized.')
      }

      await encoder.encode({
        data: data.pixels,
        delay: data.delay,
      })

      self.postMessage({ type: 'frame-done' })
      return
    }

    if (type === 'finish') {
      if (!encoder) {
        throw new Error('The GIF encoder has not been initialized.')
      }

      const blob = await encoder.flush('blob')

      self.postMessage({ type: 'done', blob })
      encoder = null
    }
  } catch (error) {
    encoder = null

    self.postMessage({
      type: 'error',
      message: error?.message || 'GIF encoding failed.',
    })
  }
}
