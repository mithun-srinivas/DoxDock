
export const SOCIAL_PRESETS = [
  { id: 'instagram-post', name: 'Instagram Post', width: 1080, height: 1080 },
  { id: 'instagram-portrait', name: 'Instagram Portrait', width: 1080, height: 1350 },
  { id: 'instagram-story', name: 'Instagram Story', width: 1080, height: 1920 },
  { id: 'facebook-cover', name: 'Facebook Cover', width: 851, height: 315 },
  { id: 'x-header', name: 'X Header', width: 1500, height: 500 },
  { id: 'linkedin-banner', name: 'LinkedIn Banner', width: 1584, height: 396 },
  { id: 'youtube-thumbnail', name: 'YouTube Thumbnail', width: 1280, height: 720 },
  { id: 'pinterest-pin', name: 'Pinterest Pin', width: 1000, height: 1500 },
]

export function calculateFit(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight)
  const width = sourceWidth * scale
  const height = sourceHeight * scale

  return {
    x: (targetWidth - width) / 2,
    y: (targetHeight - height) / 2,
    width,
    height,
  }
}

export function calculateFill(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight)
  const width = targetWidth / scale
  const height = targetHeight / scale

  return {
    x: (sourceWidth - width) / 2,
    y: (sourceHeight - height) / 2,
    width,
    height,
  }
}
