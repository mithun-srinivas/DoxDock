import { degrees } from 'pdf-lib'

/** Normalize a PDF page rotation angle to one of 0, 90, 180, 270. */
export function normalizeRotation(angle) {
  const norm = (((Number(angle) || 0) % 360) + 360) % 360
  if (norm === 90 || norm === 180 || norm === 270) return norm
  return 0
}

/**
 * Convert a single point from top-left viewport space (in PDF points)
 * to unrotated PDF user space taking CropBox origin and page rotation into account.
 */
export function viewportPointToPdfUser(vx, vy, box, rotation) {
  const { x: cx, y: cy, width: cw, height: ch } = box
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: cx + vy, y: cy + vx }
    case 180:
      return { x: cx + cw - vx, y: cy + vy }
    case 270:
      return { x: cx + cw - vy, y: cy + ch - vx }
    default:
      return { x: cx + vx, y: cy + ch - vy }
  }
}

/**
 * The part of a page that a reader sees: turned by its rotation, cut to its CropBox.
 *
 * `at(x, y, angle)` takes a point measured from the visible bottom-left corner and
 * returns the `drawText` options that put upright text there, tilted by `angle` degrees.
 */
export function visiblePage(page) {
  const box = page.getCropBox()
  const rotation = normalizeRotation(page.getRotation().angle)
  const sideways = rotation === 90 || rotation === 270
  const width = sideways ? box.height : box.width
  const height = sideways ? box.width : box.height
  const at = (x, y, angle = 0) => ({
    ...viewportPointToPdfUser(x, height - y, box, rotation),
    rotate: degrees(rotation + angle),
  })
  return { width, height, at }
}
