const CODE128_PATTERNS = [
  '212222',
  '222122',
  '222221',
  '121223',
  '121322',
  '131222',
  '122213',
  '122312',
  '132212',
  '221213',
  '221312',
  '231212',
  '112232',
  '122132',
  '122231',
  '113222',
  '123122',
  '123221',
  '223211',
  '221132',
  '221231',
  '213212',
  '223112',
  '312131',
  '311222',
  '321122',
  '321221',
  '312212',
  '322112',
  '322211',
  '212123',
  '212321',
  '232121',
  '111323',
  '131123',
  '131321',
  '112313',
  '132113',
  '132311',
  '211313',
  '231113',
  '231311',
  '112133',
  '112331',
  '132131',
  '113123',
  '113321',
  '133121',
  '313121',
  '211331',
  '231131',
  '213113',
  '213311',
  '213131',
  '311123',
  '311321',
  '331121',
  '312113',
  '312311',
  '332111',
  '314111',
  '221411',
  '431111',
  '111224',
  '111422',
  '121124',
  '121421',
  '141122',
  '141221',
  '112214',
  '112412',
  '122114',
  '122411',
  '142112',
  '142211',
  '241211',
  '221114',
  '413111',
  '241112',
  '134111',
  '111242',
  '121142',
  '121241',
  '114212',
  '124112',
  '124211',
  '411212',
  '421112',
  '421211',
  '212141',
  '214121',
  '412121',
  '111143',
  '111341',
  '131141',
  '114113',
  '114311',
  '411113',
  '411311',
  '113141',
  '114131',
  '311141',
  '411131',
  '211412',
  '211214',
  '211232',
  '2331112',
]

const EAN_L = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
]

const EAN_G = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
]

const EAN_R = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
]

const EAN_PARITY = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
]

/**
 * Calculate the EAN-13 check digit.
 * Accepts exactly 12 numeric digits.
 */
export function calculateEan13CheckDigit(value) {
  if (!/^\d{12}$/.test(String(value))) {
    throw new Error('EAN-13 needs exactly 12 digits to calculate its check digit.')
  }

  const sum = [...value].reduce((total, digit, index) => {
    return total + Number(digit) * (index % 2 === 0 ? 1 : 3)
  }, 0)

  return String((10 - (sum % 10)) % 10)
}

/**
 * Validate a 12 or 13 digit EAN-13 input.
 * A 12 digit input gets its check digit appended.
 */
export function validateEan13(value) {
  const digits = String(value).replace(/[\s-]/g, '')

  if (!/^\d{12,13}$/.test(digits)) {
    throw new Error('EAN-13 needs 12–13 digits.')
  }

  if (digits.length === 12) {
    return digits + calculateEan13CheckDigit(digits)
  }

  const expected = calculateEan13CheckDigit(digits.slice(0, 12))

  if (digits[12] !== expected) {
    throw new Error(`Invalid EAN-13 check digit. Expected ${expected}.`)
  }

  return digits
}

/**
 * Encode printable ASCII using Code 128 Set B.
 * Returns the complete sequence of bar/space patterns.
 */
export function encodeCode128(value) {
  const text = String(value)

  if (!text.length) {
    throw new Error('Enter some text to generate a Code 128 barcode.')
  }

  for (const char of text) {
    const code = char.charCodeAt(0)

    if (code < 32 || code > 126) {
      throw new Error('Code 128 supports printable ASCII characters only.')
    }
  }

  const values = [...text].map((char) => char.charCodeAt(0) - 32)

  // Start Code B has value 104.
  const checksum = values.reduce((sum, value, index) => sum + value * (index + 1), 104) % 103

  return [
    CODE128_PATTERNS[104],
    ...values.map((value) => CODE128_PATTERNS[value]),
    CODE128_PATTERNS[checksum],
    CODE128_PATTERNS[106],
  ].join('')
}

/**
 * Encode a valid EAN-13 value into a binary module string.
 * 1 = black bar, 0 = white space.
 */
export function encodeEan13(value) {
  const digits = validateEan13(value)

  let modules = '101'

  const parity = EAN_PARITY[Number(digits[0])]

  for (let i = 1; i <= 6; i++) {
    const digit = Number(digits[i])
    modules += parity[i - 1] === 'L' ? EAN_L[digit] : EAN_G[digit]
  }

  modules += '01010'

  for (let i = 7; i <= 12; i++) {
    modules += EAN_R[Number(digits[i])]
  }

  modules += '101'

  return modules
}

/**
 * Convert Code 128 width patterns into binary modules.
 */
function patternsToModules(patterns) {
  let modules = ''
  let black = true

  for (const width of patterns) {
    modules += (black ? '1' : '0').repeat(Number(width))
    black = !black
  }

  return modules
}

/**
 * Generate a crisp, scalable SVG barcode.
 */
export function generateBarcodeSvg(type, value, options = {}) {
  const {
    moduleWidth = 2,
    barHeight = 100,
    quietZone = 10,
    foreground = '#000000',
    background = '#ffffff',
  } = options

  if (
    !Number.isFinite(moduleWidth) ||
    moduleWidth <= 0 ||
    !Number.isFinite(barHeight) ||
    barHeight <= 0 ||
    !Number.isFinite(quietZone) ||
    quietZone < 0
  ) {
    throw new Error('Invalid barcode dimensions.')
  }

  let modules
  let displayValue = String(value)

  if (type === 'code128') {
    modules = patternsToModules(encodeCode128(value))
  } else if (type === 'ean13') {
    displayValue = validateEan13(value)
    modules = encodeEan13(displayValue)
  } else {
    throw new Error('Unsupported barcode type.')
  }

  const textHeight = 24
  const width = (modules.length + quietZone * 2) * moduleWidth
  const height = barHeight + textHeight + 12

  const escapeXml = (text) =>
    text.replace(
      /[&<>"']/g,
      (char) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&apos;',
        })[char],
    )

  const rects = []
  let start = -1

  for (let i = 0; i <= modules.length; i++) {
    if (modules[i] === '1' && start === -1) {
      start = i
    }

    if ((modules[i] !== '1' || i === modules.length) && start !== -1) {
      rects.push(
        `<rect x="${(start + quietZone) * moduleWidth}" y="0" width="${(i - start) * moduleWidth}" height="${barHeight}" fill="${foreground}"/>`,
      )
      start = -1
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(type)} barcode for ${escapeXml(displayValue)}">
  <rect width="100%" height="100%" fill="${background}"/>
  ${rects.join('\n  ')}
  <text x="${width / 2}" y="${barHeight + 19}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="${foreground}">${escapeXml(displayValue)}</text>
</svg>`
}

/**
 * Download SVG locally.
 */
export function downloadBarcodeSvg(svg, filename = 'barcode.svg') {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  link.click()

  URL.revokeObjectURL(url)
}

/**
 * Convert SVG into PNG using browser Canvas.
 */
export function downloadBarcodePng(svg, filename = 'barcode.png', scale = 3) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const image = new Image()

    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = image.width * scale
        canvas.height = image.height * scale

        const context = canvas.getContext('2d')

        if (!context) {
          throw new Error('Could not create canvas context.')
        }

        context.scale(scale, scale)
        context.drawImage(image, 0, 0)

        canvas.toBlob((png) => {
          if (!png) {
            reject(new Error('Could not export PNG.'))
            return
          }

          const pngUrl = URL.createObjectURL(png)
          const link = document.createElement('a')
          link.href = pngUrl
          link.download = filename
          link.click()

          URL.revokeObjectURL(pngUrl)
          resolve()
        }, 'image/png')
      } catch (error) {
        reject(error)
      } finally {
        URL.revokeObjectURL(url)
      }
    }

    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not render barcode SVG.'))
    }

    image.src = url
  })
}
