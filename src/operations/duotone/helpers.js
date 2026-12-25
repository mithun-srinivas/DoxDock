import { luminance, filterPixels } from '../../lib/raster.js'
function rgb(hex) {
  return hex
    .slice(1)
    .match(/../g)
    .map((n) => parseInt(n, 16))
}
export function duotone(data, shadows, highlights) {
  const low = rgb(shadows),
    high = rgb(highlights)
  for (let i = 0; i < data.length; i += 4) {
    const t = luminance(data, i) / 255
    for (let c = 0; c < 3; c++) data[i + c] = low[c] + (high[c] - low[c]) * t
  }
}
export function render(image, { shadows, highlights }) {
  return filterPixels(image, ({ data }) => duotone(data, shadows, highlights))
}
