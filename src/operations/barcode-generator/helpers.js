import JsBarcode from 'jsbarcode'

export function normalize(value, format) {
  if (format === 'EAN13') {
    if (!/^\d{12,13}$/.test(value)) throw new Error('EAN-13 needs 12 or 13 digits.')
    const base = value.slice(0, 12)
    const sum = Array.from(base).reduce((total, n, i) => total + Number(n) * (i % 2 ? 3 : 1), 0)
    const full = base + ((10 - (sum % 10)) % 10)
    if (value.length === 13 && full !== value)
      throw new Error('Invalid EAN-13 check digit. Expected ' + full[12] + '.')
    return full
  }
  if (!/^[ -~]{1,80}$/.test(value)) throw new Error('Code 128 needs 1–80 printable ASCII characters.')
  return value
}

export function draw(target, value, format) {
  JsBarcode(target, normalize(value, format), {
    format,
    width: 3,
    height: 130,
    margin: 36,
    fontSize: 26,
    displayValue: true,
  })
}
