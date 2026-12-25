const MAX_ATTEMPTS = 6
const MIN_DPI = 72
const MAX_DPI = 200
const MIN_QUALITY = 0.3
const MAX_QUALITY = 0.95

function settingsAt(strength) {
  return {
    dpi: Math.round(MAX_DPI * Math.pow(MIN_DPI / MAX_DPI, strength)),
    quality: Math.round((MAX_QUALITY - (MAX_QUALITY - MIN_QUALITY) * strength) * 100) / 100,
  }
}

/** Try a bounded range of rasterization settings and keep the closest result to the target. */
export async function compressToTarget(targetBytes, compressAt, onProgress) {
  if (!Number.isFinite(targetBytes) || targetBytes <= 0) {
    throw new Error('Target size must be greater than zero.')
  }

  let weakerCompression = 0
  let strongerCompression = 1
  let best = null
  let attempt = 0
  const evaluate = async (strength) => {
    const index = attempt++
    const candidate = await compressAt(settingsAt(strength), (value, message) => {
      const progress = value == null ? null : (index + value) / MAX_ATTEMPTS
      onProgress?.(
        progress,
        `Trying compression ${index + 1} of ${MAX_ATTEMPTS}…${message ? ` ${message}` : ''}`,
      )
    })

    if (
      !best ||
      (candidate.size <= targetBytes
        ? best.size > targetBytes || targetBytes - candidate.size < targetBytes - best.size
        : best.size > targetBytes && candidate.size < best.size)
    ) {
      best = { blob: candidate, size: candidate.size, ...settingsAt(strength) }
    }

    if (candidate.size <= targetBytes) strongerCompression = strength
    else weakerCompression = strength
  }

  await evaluate(weakerCompression)
  await evaluate(strongerCompression)

  for (let i = 2; i < MAX_ATTEMPTS; i++) {
    await evaluate((weakerCompression + strongerCompression) / 2)
  }

  onProgress?.(1, 'Compression attempts complete')
  return { ...best, targetBytes, reachedTarget: best.size <= targetBytes, attempts: MAX_ATTEMPTS }
}
