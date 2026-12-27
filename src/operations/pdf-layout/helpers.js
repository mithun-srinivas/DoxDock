import { EncryptedPDFError, PDFDocument } from 'pdf-lib'

const PAGE_SIZES = {
  a4: [595.28, 841.89],
  letter: [612, 792],
}

const PER_SHEET_VALUES = [1, 2, 4, 6, 9]

/**
 * @param {number} perSheet
 * @param {'portrait'|'landscape'} orientation
 * @returns {{rows:number, columns:number}}
 */
export function gridFor(perSheet, orientation) {
  if (!PER_SHEET_VALUES.includes(perSheet)) {
    throw new Error('Pages per sheet must be 1, 2, 4, 6, or 9.')
  }
  if (orientation !== 'portrait' && orientation !== 'landscape') {
    throw new Error('Orientation must be portrait or landscape.')
  }

  if (perSheet === 1) return { rows: 1, columns: 1 }
  if (perSheet === 2) {
    return orientation === 'landscape' ? { rows: 1, columns: 2 } : { rows: 2, columns: 1 }
  }
  if (perSheet === 4) return { rows: 2, columns: 2 }
  if (perSheet === 6) {
    return orientation === 'landscape' ? { rows: 2, columns: 3 } : { rows: 3, columns: 2 }
  }
  return { rows: 3, columns: 3 }
}

/**
 * Return each imposed side as a pair of zero-based page indexes (or null blanks).
 * @param {number} pageCount
 * @returns {[number|null, number|null][]}
 */
export function bookletOrder(pageCount) {
  if (!Number.isInteger(pageCount) || pageCount < 0) {
    throw new Error('Page count must be a non-negative whole number.')
  }

  const paddedCount = Math.ceil(pageCount / 4) * 4
  const pages = Array.from({ length: paddedCount }, (_, index) => (index < pageCount ? index : null))
  const order = []

  for (let sheet = 0; sheet < paddedCount / 4; sheet++) {
    order.push([pages[paddedCount - 1 - 2 * sheet], pages[2 * sheet]])
    order.push([pages[2 * sheet + 1], pages[paddedCount - 2 - 2 * sheet]])
  }

  return order
}

function pageRotationMatrix(box, angle) {
  const { x, y, width, height } = box
  switch (((angle % 360) + 360) % 360) {
    case 0:
      return [1, 0, 0, 1, -x, -y]
    case 90:
      return [0, -1, 1, 0, -y, x + width]
    case 180:
      return [-1, 0, 0, -1, x + width, y + height]
    case 270:
      return [0, 1, -1, 0, y + height, -x]
    default:
      throw new Error('This PDF contains a page with an unsupported rotation.')
  }
}

/**
 * @param {File} file
 * @param {{perSheet?:number, orientation?:'portrait'|'landscape', booklet?:boolean, paper?:'a4'|'letter'}} [options]
 * @param {(value:number, message:string)=>void} [onProgress]
 * @returns {Promise<Blob>}
 */
export async function layoutPdf(file, options = {}, onProgress) {
  const { perSheet = 1, orientation = 'portrait', booklet = false, paper = 'a4' } = options ?? {}
  const layoutOrientation = booklet ? 'landscape' : orientation
  const layoutPerSheet = booklet ? 2 : perSheet
  const grid = gridFor(layoutPerSheet, layoutOrientation)

  if (!Object.hasOwn(PAGE_SIZES, paper)) {
    throw new Error('Paper must be A4 or Letter.')
  }

  onProgress?.(0.05, 'Opening PDF…')
  let bytes
  try {
    bytes = await file.arrayBuffer()
  } catch {
    throw new Error('Could not read this file.')
  }

  let source
  try {
    source = await PDFDocument.load(bytes)
  } catch (error) {
    // pdf-lib's transpiled error loses its subclass prototype, so compare its canonical message.
    if (error?.message === new EncryptedPDFError().message) {
      throw new Error('Password-protected PDFs are not supported.', { cause: error })
    }
    throw new Error('The file could not be read and may be damaged.', { cause: error })
  }

  try {
    const form = source.getForm()
    if (form.getFields().length) form.flatten()
  } catch (error) {
    throw new Error('Could not preserve this PDF’s filled form values.', { cause: error })
  }

  const sourcePages = source.getPages()
  const pageCount = sourcePages.length
  if (!pageCount) throw new Error('This PDF has no pages.')

  const [portraitWidth, portraitHeight] = PAGE_SIZES[paper]
  const sheetWidth = layoutOrientation === 'landscape' ? portraitHeight : portraitWidth
  const sheetHeight = layoutOrientation === 'landscape' ? portraitWidth : portraitHeight
  const cellWidth = sheetWidth / grid.columns
  const cellHeight = sheetHeight / grid.rows
  const output = await PDFDocument.create()
  const embeddablePages = []

  for (let index = 0; index < sourcePages.length; index++) {
    const page = sourcePages[index]
    if (!page.node.Contents()) continue

    const box = page.getCropBox()
    const angle = page.getRotation().angle
    if (angle % 90 !== 0) {
      throw new Error('This PDF contains a page with an unsupported rotation.')
    }
    if (box.width <= 0 || box.height <= 0) {
      throw new Error('This PDF contains a page with an invalid CropBox.')
    }

    embeddablePages.push({
      index,
      page,
      box: { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height },
      matrix: pageRotationMatrix(box, angle),
      rotation: ((angle % 360) + 360) % 360,
    })
  }

  onProgress?.(0.1, 'Preparing pages…')
  const embedded = await output.embedPages(
    embeddablePages.map(({ page }) => page),
    embeddablePages.map(({ box }) => box),
    embeddablePages.map(({ matrix }) => matrix),
  )
  const embeddedByIndex = new Map(
    embeddablePages.map(({ index, rotation }, embeddedIndex) => [
      index,
      { embedded: embedded[embeddedIndex], rotation },
    ]),
  )

  const sheetPages = bookletOrder(pageCount)
  const outputSides = booklet
    ? sheetPages
    : Array.from({ length: Math.ceil(pageCount / layoutPerSheet) }, (_, sheet) =>
        Array.from({ length: layoutPerSheet }, (_, cell) => sheet * layoutPerSheet + cell).map((index) =>
          index < pageCount ? index : null,
        ),
      )

  for (let side = 0; side < outputSides.length; side++) {
    onProgress?.(
      0.15 + (side / outputSides.length) * 0.75,
      `Arranging sheet ${side + 1} of ${outputSides.length}…`,
    )
    const outputPage = output.addPage([sheetWidth, sheetHeight])

    for (let cell = 0; cell < layoutPerSheet; cell++) {
      const sourceIndex = outputSides[side][cell]
      if (sourceIndex == null) continue

      const details = embeddedByIndex.get(sourceIndex)
      if (!details) continue

      const { embedded: embeddedPage, rotation } = details
      const visualWidth = rotation === 90 || rotation === 270 ? embeddedPage.height : embeddedPage.width
      const visualHeight = rotation === 90 || rotation === 270 ? embeddedPage.width : embeddedPage.height
      const scale = Math.min(cellWidth / visualWidth, cellHeight / visualHeight)
      const column = cell % grid.columns
      const row = Math.floor(cell / grid.columns)
      const x = column * cellWidth + (cellWidth - visualWidth * scale) / 2
      const y = sheetHeight - (row + 1) * cellHeight + (cellHeight - visualHeight * scale) / 2

      outputPage.drawPage(embeddedPage, { x, y, xScale: scale, yScale: scale })
    }
  }

  onProgress?.(0.95, 'Saving PDF…')
  const result = await output.save()
  onProgress?.(1, 'Done')
  return new Blob([result], { type: 'application/pdf' })
}
