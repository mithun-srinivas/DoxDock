import exifr from 'exifr'
export function describe(tags = {}) {
  const entries = Object.entries(tags).map(([key, value]) => [
    key,
    value instanceof Date
      ? value.toLocaleString()
      : ArrayBuffer.isView(value)
        ? Array.from(value).join(', ')
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value),
  ])
  const { latitude, longitude } = tags
  const coordinates =
    Number.isFinite(latitude) && Number.isFinite(longitude) ? latitude + ', ' + longitude : null
  return {
    entries,
    coordinates,
    gps: !!coordinates || entries.some(([key]) => /^GPS|^latitude$|^longitude$/i.test(key)),
  }
}
export async function readExif(file) {
  const tags = await exifr.parse(await file.arrayBuffer(), {
    ihdr: false,
    interop: true,
    makerNote: true,
    userComment: true,
    reviveValues: false,
    translateValues: true,
  })
  return describe(tags)
}
