export function point(x, y, width, height) {
  return [Math.max(0, Math.min(width - 1, Math.floor(x))), Math.max(0, Math.min(height - 1, Math.floor(y)))]
}
export function colors([r, g, b]) {
  const high = Math.max(r, g, b),
    low = Math.min(r, g, b),
    delta = high - low
  const l = (high + low) / 510
  const s = delta ? delta / 255 / (1 - Math.abs(2 * l - 1)) : 0
  const sector = !delta
    ? 0
    : high === r
      ? (g - b) / delta
      : high === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4
  const h = delta ? Math.round(60 * sector + 360) % 360 : 0
  return [
    '#' +
      [r, g, b]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase(),
    'rgb(' + [r, g, b].join(', ') + ')',
    'hsl(' + h + ', ' + Math.round(s * 100) + '%, ' + Math.round(l * 100) + '%)',
  ]
}
