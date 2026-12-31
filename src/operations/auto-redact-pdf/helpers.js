const D = [
  '0123456789',
  '1234067895',
  '2340178956',
  '3401289567',
  '4012395678',
  '5987604321',
  '6598710432',
  '7659821043',
  '8765932104',
  '9876543210',
]
const P = [
  '0123456789',
  '1576283094',
  '5803796142',
  '8916043527',
  '9453126870',
  '4286573901',
  '2793806415',
  '7046913258',
]

const digits = (s) => s.replace(/\D/g, '')

export function verhoeff(value) {
  const check = [...digits(value)].reverse().reduce((c, n, i) => Number(D[c][Number(P[i % 8][Number(n)])]), 0)
  return check === 0
}

export function luhn(value) {
  const sum = [...digits(value)].reverse().reduce((total, n, i) => {
    const x = Number(n) * (i % 2 ? 2 : 1)
    return total + (x > 9 ? x - 9 : x)
  }, 0)
  return sum % 10 === 0
}

// Order matters: earlier rules win when two matches overlap
const RULES = [
  { type: 'email', regex: /[\w.%+-]+@[\w-]+(\.[\w-]+)*\.[A-Za-z]{2,}/g },
  { type: 'card', regex: /(?<!\w)\d(?:[ -]?\d){12,18}(?!\w)/g, valid: luhn },
  { type: 'aadhaar', regex: /(?<!\w)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\w)/g, valid: verhoeff },
  { type: 'pan', regex: /(?<!\w)[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z](?!\w)/g },
  { type: 'phone', regex: /(?<![\w+])(?:\+91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}(?!\w)/g },
  { type: 'phone', regex: /(?<![\w+])\+\d{1,3}(?:[ -]?\d{2,5}){2,4}(?!\w)/g },
]

export function findPII(text) {
  const found = []
  for (const { type, regex, valid } of RULES) {
    for (const match of text.matchAll(regex)) {
      const value = match[0]
      const start = match.index
      const end = start + value.length
      if (valid && !valid(value)) continue
      if (found.some((f) => start < f.end && end > f.start)) continue
      found.push({ type, value, start, end })
    }
  }
  return found.sort((a, b) => a.start - b.start)
}
