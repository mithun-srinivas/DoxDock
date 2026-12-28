import { PDFDocument, PDFName, PDFString, PDFArray, StandardFonts, rgb } from 'pdf-lib'

export const LAYOUT_FORMAT_KIND = 'doxdock-form-layout'
export const LAYOUT_FORMAT_VERSION = 1

export const MIN_FIELD_SIZE = 10

export const FIELD_TYPES = {
  text: {
    id: 'text',
    label: 'Text field',
    shortLabel: 'Text',
    icon: 'type',
    defaultWidth: 180,
    defaultHeight: 26,
    prefix: 'text',
  },
  checkbox: {
    id: 'checkbox',
    label: 'Checkbox',
    shortLabel: 'Check',
    icon: 'check',
    defaultWidth: 18,
    defaultHeight: 18,
    prefix: 'checkbox',
  },
  radio: {
    id: 'radio',
    label: 'Radio button',
    shortLabel: 'Radio',
    icon: 'circle',
    defaultWidth: 18,
    defaultHeight: 18,
    prefix: 'radio_group',
  },
  dropdown: {
    id: 'dropdown',
    label: 'Dropdown',
    shortLabel: 'Select',
    icon: 'chevronDown',
    defaultWidth: 180,
    defaultHeight: 26,
    prefix: 'dropdown',
  },
  signature: {
    id: 'signature',
    label: 'Signature',
    shortLabel: 'Sign',
    icon: 'pen',
    defaultWidth: 200,
    defaultHeight: 48,
    prefix: 'signature',
  },
}

export const FIELD_TYPE_LIST = Object.values(FIELD_TYPES)

// Subtle, high-contrast color tokens for overlay rendering (Tailwind classes).
export const FIELD_STYLE = {
  text: {
    border: 'border-sky-500',
    bg: 'bg-sky-500/12',
    badge: 'bg-sky-600 text-white',
    ring: 'ring-sky-500/50',
  },
  checkbox: {
    border: 'border-emerald-500',
    bg: 'bg-emerald-500/15',
    badge: 'bg-emerald-600 text-white',
    ring: 'ring-emerald-500/50',
  },
  radio: {
    border: 'border-violet-500',
    bg: 'bg-violet-500/15',
    badge: 'bg-violet-600 text-white',
    ring: 'ring-violet-500/50',
  },
  dropdown: {
    border: 'border-amber-500',
    bg: 'bg-amber-500/15',
    badge: 'bg-amber-600 text-white',
    ring: 'ring-amber-500/50',
  },
  signature: {
    border: 'border-rose-500',
    bg: 'bg-rose-500/12',
    badge: 'bg-rose-600 text-white',
    ring: 'ring-rose-500/50',
  },
}

const VALID_TYPE_IDS = new Set(Object.keys(FIELD_TYPES))

let idCounter = 0

export function makeFieldId() {
  idCounter += 1
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `field_${Date.now().toString(36)}_${idCounter}`
}

/** Load a pdf.js document from bytes (copies buffer so original stays intact for export). */
export async function openPdfForDesign(bytes) {
  const { loadPdf } = await import('../../lib/pdfjs.js')
  return loadPdf(bytes.slice(0))
}

/**
 * Render one page into a canvas at a target CSS width.
 * Returns the page viewport size in PDF points and the CSS px-per-point scale.
 */
export async function renderPdfPage(pdfjsDoc, pageNumber, canvas, cssWidth) {
  const page = await pdfjsDoc.getPage(pageNumber)
  const base = page.getViewport({ scale: 1 })
  const widthPt = base.width
  const heightPt = base.height
  const scale = cssWidth / widthPt
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const viewport = page.getViewport({ scale: scale * dpr })

  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${heightPt * scale}px`

  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  if (canvas.__task) {
    try {
      canvas.__task.cancel()
    } catch {
      /* ignore */
    }
  }
  const task = page.render({ canvasContext: ctx, viewport })
  canvas.__task = task
  task.promise
    .catch(() => {})
    .finally(() => {
      if (canvas.__task === task) canvas.__task = null
    })

  return { widthPt, heightPt, scale, rotation: base.rotation || 0 }
}

/** Round a coordinate or dimension to 1 decimal place for clean PDF/JSON output. */
export function roundPt(value) {
  return Math.round(Number(value || 0) * 10) / 10
}

/** Sanitize a user-provided AcroForm field name. */
export function sanitizeFieldName(raw, fallback = 'field') {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\./g, '_')
    .replace(/\s+/g, '_')
  return cleaned || fallback
}

/**
 * Create a unique field name that does not collide with any existing names.
 */
export function uniqueName(base, used) {
  const clean = sanitizeFieldName(base)
  if (!used.has(clean)) {
    used.add(clean)
    return clean
  }
  let n = 2
  while (used.has(`${clean}_${n}`)) n += 1
  const next = `${clean}_${n}`
  used.add(next)
  return next
}

/**
 * Keep a field rectangle within the visible page bounds and above minimum size.
 * Coordinates are top-left PDF points relative to the rendered page viewport.
 */
export function clampFieldToPage(rect, pageWidth, pageHeight, minSize = MIN_FIELD_SIZE) {
  const maxW = Math.max(minSize, pageWidth)
  const maxH = Math.max(minSize, pageHeight)
  const width = Math.min(Math.max(Number(rect.width) || minSize, minSize), maxW)
  const height = Math.min(Math.max(Number(rect.height) || minSize, minSize), maxH)
  const x = Math.min(Math.max(Number(rect.x) || 0, 0), Math.max(0, pageWidth - width))
  const y = Math.min(Math.max(Number(rect.y) || 0, 0), Math.max(0, pageHeight - height))
  return {
    x: roundPt(x),
    y: roundPt(y),
    width: roundPt(width),
    height: roundPt(height),
  }
}

/** Convert a rectangle in CSS overlay pixels to top-left PDF points. */
export function screenRectToPdfRect(rect, pageWidthPt, pageHeightPt, canvasWidth, canvasHeight) {
  const cw = canvasWidth || pageWidthPt || 1
  const ch = canvasHeight || pageHeightPt || 1
  return {
    x: (rect.x / cw) * pageWidthPt,
    y: (rect.y / ch) * pageHeightPt,
    width: (rect.width / cw) * pageWidthPt,
    height: (rect.height / ch) * pageHeightPt,
  }
}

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
function viewportPointToPdfUser(vx, vy, box, rotation) {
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
 * Convert a top-left PDF-point rectangle into pdf-lib's bottom-left user-space rectangle.
 * Supports arbitrary page rotation (0/90/180/270) and non-zero CropBox origins.
 */
export function toPdfUserRect(rect, cropBox, rotation = 0) {
  const p1 = viewportPointToPdfUser(rect.x, rect.y, cropBox, rotation)
  const p2 = viewportPointToPdfUser(rect.x + rect.width, rect.y + rect.height, cropBox, rotation)
  const x = Math.min(p1.x, p2.x)
  const y = Math.min(p1.y, p2.y)
  const width = Math.abs(p2.x - p1.x)
  const height = Math.abs(p2.y - p1.y)
  return { x, y, width, height }
}

/** Convert a top-left rect to bottom-left coords for an unrotated page starting at (0, 0). */
export function pdfTopLeftToPdfBottomLeft(rect, pageHeightPt) {
  return toPdfUserRect(rect, { x: 0, y: 0, width: 0, height: pageHeightPt }, 0)
}

/**
 * Build a new field descriptor with sensible defaults and unique names.
 */
export function createField(type, pageIndex, rect, existingFields = [], pageDims = null) {
  const def = FIELD_TYPES[type] || FIELD_TYPES.text
  const nonRadioNames = new Set(existingFields.filter((f) => f.type !== 'radio').map((f) => f.name))

  let name
  let optionValue = ''
  if (type === 'radio') {
    const existingRadio = existingFields.filter((f) => f.type === 'radio')
    // Reuse the most recent radio group name by default so placing several
    // radios quickly builds a mutually exclusive group automatically.
    const lastGroup = existingRadio.length ? existingRadio[existingRadio.length - 1].name : `${def.prefix}_1`
    name = lastGroup
    const usedOptions = new Set(existingRadio.filter((f) => f.name === name).map((f) => f.optionValue))
    let optIdx = 1
    while (usedOptions.has(`option_${optIdx}`)) optIdx += 1
    optionValue = `option_${optIdx}`
  } else {
    let idx = existingFields.filter((f) => f.type === type).length + 1
    let candidate = `${def.prefix}_${idx}`
    while (nonRadioNames.has(candidate)) {
      idx += 1
      candidate = `${def.prefix}_${idx}`
    }
    name = candidate
  }

  const rawRect = {
    x: rect.x,
    y: rect.y,
    width: rect.width ?? def.defaultWidth,
    height: rect.height ?? def.defaultHeight,
  }
  const bounded = pageDims
    ? clampFieldToPage(rawRect, pageDims.widthPt, pageDims.heightPt)
    : {
        x: roundPt(rawRect.x),
        y: roundPt(rawRect.y),
        width: roundPt(Math.max(rawRect.width, MIN_FIELD_SIZE)),
        height: roundPt(Math.max(rawRect.height, MIN_FIELD_SIZE)),
      }

  return {
    id: makeFieldId(),
    type: def.id,
    pageIndex,
    ...bounded,
    name,
    optionValue,
    defaultValue: '',
    defaultChecked: false,
    multiline: false,
    required: false,
    readOnly: false,
    fontSize: 12,
    options: type === 'dropdown' ? ['Option 1', 'Option 2', 'Option 3'] : [],
    tooltip: '',
  }
}

/**
 * Duplicate a field slightly offset from the original, giving it a fresh id and
 * unique name (or next unique option value for radio buttons in the same group).
 */
export function duplicateField(source, existingFields, pageDims = null) {
  const offset = 14
  const nextRect = {
    x: source.x + offset,
    y: source.y + offset,
    width: source.width,
    height: source.height,
  }
  const bounded = pageDims ? clampFieldToPage(nextRect, pageDims.widthPt, pageDims.heightPt) : nextRect

  if (source.type === 'radio') {
    const usedOptions = new Set(
      existingFields.filter((f) => f.type === 'radio' && f.name === source.name).map((f) => f.optionValue),
    )
    let n = 1
    while (usedOptions.has(`option_${n}`)) n += 1
    return {
      ...source,
      id: makeFieldId(),
      ...bounded,
      optionValue: `option_${n}`,
      defaultChecked: false,
    }
  }

  const used = new Set(existingFields.filter((f) => f.type !== 'radio').map((f) => f.name))
  return {
    ...source,
    id: makeFieldId(),
    ...bounded,
    name: uniqueName(source.name, used),
    options: [...(source.options || [])],
  }
}

/**
 * Normalize dropdown options from a newline-separated string or array.
 */
export function normalizeOptions(input) {
  const list = Array.isArray(input) ? input : String(input ?? '').split(/\r?\n/)
  const seen = new Set()
  const out = []
  for (const raw of list) {
    const v = String(raw).trim()
    if (!v || seen.has(v)) continue
    seen.add(v)
    out.push(v)
  }
  return out
}

/**
 * Serialize a field layout to a reusable JSON template (contains NO PDF bytes or file paths).
 */
export function serializeLayout(fields) {
  const clean = (fields || []).map((f) => ({
    type: f.type,
    pageIndex: Number(f.pageIndex) || 0,
    x: roundPt(f.x),
    y: roundPt(f.y),
    width: roundPt(f.width),
    height: roundPt(f.height),
    name: String(f.name || ''),
    optionValue: f.type === 'radio' ? String(f.optionValue || '') : undefined,
    defaultValue: f.type === 'text' || f.type === 'dropdown' ? String(f.defaultValue || '') : undefined,
    defaultChecked: f.type === 'checkbox' || f.type === 'radio' ? Boolean(f.defaultChecked) : undefined,
    multiline: f.type === 'text' ? Boolean(f.multiline) : undefined,
    required: Boolean(f.required),
    readOnly: Boolean(f.readOnly),
    fontSize:
      f.type === 'text' || f.type === 'dropdown'
        ? Math.max(6, Math.min(72, Number(f.fontSize) || 12))
        : undefined,
    options: f.type === 'dropdown' ? normalizeOptions(f.options) : undefined,
    tooltip: f.tooltip ? String(f.tooltip) : undefined,
  }))

  return JSON.stringify(
    {
      kind: LAYOUT_FORMAT_KIND,
      version: LAYOUT_FORMAT_VERSION,
      fields: clean,
    },
    null,
    2,
  )
}

/**
 * Parse and validate a saved JSON layout template.
 * Returns `{ fields, skippedOutOfRange }`.
 */
export function parseLayout(jsonText, pageCount = Infinity) {
  let data
  try {
    data = JSON.parse(String(jsonText || ''))
  } catch {
    throw new Error('Could not parse layout JSON. Make sure you selected a valid template file.')
  }

  if (!data || typeof data !== 'object' || !Array.isArray(data.fields)) {
    throw new Error('Invalid layout file: expected an object with a "fields" array.')
  }
  if (data.kind && data.kind !== LAYOUT_FORMAT_KIND) {
    throw new Error('Unrecognized layout file format.')
  }

  const fields = []
  let skippedOutOfRange = 0

  for (let i = 0; i < data.fields.length; i += 1) {
    const raw = data.fields[i]
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Invalid field entry at index ${i}.`)
    }
    if (!VALID_TYPE_IDS.has(raw.type)) {
      throw new Error(`Unsupported field type "${raw.type}" at index ${i}.`)
    }
    const pageIndex = Math.floor(Number(raw.pageIndex))
    if (!Number.isFinite(pageIndex) || pageIndex < 0) {
      throw new Error(`Invalid page index at field ${i + 1}.`)
    }
    if (pageIndex >= pageCount) {
      skippedOutOfRange += 1
      continue
    }

    const width = Number(raw.width)
    const height = Number(raw.height)
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      throw new Error(`Field ${i + 1} must have positive width and height.`)
    }

    const x = Number(raw.x)
    const y = Number(raw.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(`Field ${i + 1} has invalid coordinates.`)
    }

    const def = FIELD_TYPES[raw.type]
    fields.push({
      id: makeFieldId(),
      type: raw.type,
      pageIndex,
      x: roundPt(Math.max(0, x)),
      y: roundPt(Math.max(0, y)),
      width: roundPt(Math.max(MIN_FIELD_SIZE, width)),
      height: roundPt(Math.max(MIN_FIELD_SIZE, height)),
      name: sanitizeFieldName(raw.name, `${def.prefix}_${i + 1}`),
      optionValue: raw.type === 'radio' ? sanitizeFieldName(raw.optionValue, `option_${i + 1}`) : '',
      defaultValue: raw.type === 'text' || raw.type === 'dropdown' ? String(raw.defaultValue || '') : '',
      defaultChecked: raw.type === 'checkbox' || raw.type === 'radio' ? Boolean(raw.defaultChecked) : false,
      multiline: raw.type === 'text' ? Boolean(raw.multiline) : false,
      required: Boolean(raw.required),
      readOnly: Boolean(raw.readOnly),
      fontSize:
        raw.type === 'text' || raw.type === 'dropdown'
          ? Math.max(6, Math.min(72, Number(raw.fontSize) || 12))
          : 12,
      options:
        raw.type === 'dropdown'
          ? normalizeOptions(raw.options).length
            ? normalizeOptions(raw.options)
            : ['Option 1', 'Option 2']
          : [],
      tooltip: raw.tooltip ? String(raw.tooltip) : '',
    })
  }

  return { fields, skippedOutOfRange }
}

/**
 * Create a spec-compliant AcroForm signature widget field directly with pdf-lib
 * low-level objects (pdf-lib does not expose a high-level `form.createSignature()`).
 */
function addSignatureField(doc, form, page, rect, name, field, rotation) {
  const { context } = doc
  let ff = 0
  if (field.readOnly) ff |= 1 << 0 // ReadOnly flag (bit 1)
  if (field.required) ff |= 1 << 1 // Required flag (bit 2)

  // Minimal normal appearance stream so PDF viewers show a crisp signable box.
  const w = Math.max(1, rect.width)
  const h = Math.max(1, rect.height)
  const apCommands = [
    'q',
    '0.98 0.99 1 rg',
    `0 0 ${w.toFixed(2)} ${h.toFixed(2)} re`,
    'f',
    '0.39 0.45 0.55 RG',
    '0.75 w',
    `0.375 0.375 ${(w - 0.75).toFixed(2)} ${(h - 0.75).toFixed(2)} re`,
    'S',
    'Q',
  ].join('\n')

  const apStream = context.flateStream(apCommands, {
    Type: 'XObject',
    Subtype: 'Form',
    FormType: 1,
    BBox: [0, 0, w, h],
    Resources: {},
  })
  const apStreamRef = context.register(apStream)

  const widgetDict = {
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Widget'),
    FT: PDFName.of('Sig'),
    T: PDFString.of(name),
    Rect: [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height],
    F: 4, // Print flag
    P: page.ref,
    BS: context.obj({ Type: 'Border', W: 1, S: 'S' }),
    MK: context.obj({
      BC: [0.39, 0.45, 0.55],
      BG: [0.98, 0.99, 1],
      ...(rotation ? { R: rotation } : {}),
    }),
    AP: context.obj({ N: apStreamRef }),
  }
  if (ff) widgetDict.Ff = ff
  if (field.tooltip) widgetDict.TU = PDFString.of(field.tooltip)

  const sigWidgetRef = context.register(context.obj(widgetDict))

  // Attach widget annotation to the page's /Annots array.
  let annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
  if (!annots) {
    annots = context.obj([])
    page.node.set(PDFName.of('Annots'), annots)
  }
  annots.push(sigWidgetRef)

  // Register field in the AcroForm root /Fields array.
  let acroFields = form.acroForm.dict.lookupMaybe(PDFName.of('Fields'), PDFArray)
  if (!acroFields) {
    acroFields = context.obj([])
    form.acroForm.dict.set(PDFName.of('Fields'), acroFields)
  }
  acroFields.push(sigWidgetRef)
}

function setOptionalTooltip(acroField, tooltip) {
  if (tooltip && acroField?.dict) {
    acroField.dict.set(PDFName.of('TU'), PDFString.of(String(tooltip)))
  }
}

function applyWidgetRotation(acroField, widgetIndex, rect, rotation) {
  const widget = acroField.getWidgets()[widgetIndex]
  if (!widget) return
  widget.setRectangle(rect)
  if (rotation) {
    widget.getOrCreateAppearanceCharacteristics().setRotation(rotation)
  }
}

/**
 * Write all designer fields onto the PDF as real AcroForm fields and return a Blob.
 * Preserves existing form fields and avoids name collisions.
 */
export async function applyFormFields(origBytes, fields, onProgress) {
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new Error('Add at least one form field before exporting.')
  }

  onProgress?.(0.1, 'Opening PDF…')
  let doc
  try {
    doc = await PDFDocument.load(origBytes)
  } catch {
    throw new Error('Could not read this PDF. Encrypted or corrupted PDFs are not supported.')
  }

  const pages = doc.getPages()
  const form = doc.getForm()
  const font = await doc.embedFont(StandardFonts.Helvetica)

  // Track already-used AcroForm field names so we never collide with existing fields.
  const usedNames = new Set(form.getFields().map((f) => f.getName()))
  const radioGroups = new Map() // groupName -> { group, usedOptions, selectedOption, required, readOnly }

  const borderColor = rgb(0.39, 0.45, 0.55)
  const bgColor = rgb(0.97, 0.98, 1)
  const textColor = rgb(0.06, 0.09, 0.16)

  onProgress?.(0.3, 'Adding form fields…')

  for (let i = 0; i < fields.length; i += 1) {
    const f = fields[i]
    const page = pages[f.pageIndex]
    if (!page) continue

    const cropBox = page.getCropBox()
    const rotation = normalizeRotation(page.getRotation().angle)
    const rect = toPdfUserRect(f, cropBox, rotation)
    const baseOpts = {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      borderColor,
      borderWidth: 1,
      backgroundColor: bgColor,
      textColor,
    }

    if (f.type === 'text') {
      const name = uniqueName(f.name || `text_${i + 1}`, usedNames)
      const tf = form.createTextField(name)
      if (f.multiline) tf.enableMultiline()
      if (f.required) tf.enableRequired()
      if (f.readOnly) tf.enableReadOnly()
      setOptionalTooltip(tf.acroField, f.tooltip)
      if (f.defaultValue) tf.setText(String(f.defaultValue))
      tf.addToPage(page, { ...baseOpts, font })
      applyWidgetRotation(tf.acroField, 0, rect, rotation)
      if (f.fontSize) tf.setFontSize(Math.max(6, Math.min(72, Number(f.fontSize) || 12)))
    } else if (f.type === 'checkbox') {
      const name = uniqueName(f.name || `checkbox_${i + 1}`, usedNames)
      const cb = form.createCheckBox(name)
      if (f.required) cb.enableRequired()
      if (f.readOnly) cb.enableReadOnly()
      setOptionalTooltip(cb.acroField, f.tooltip)
      cb.addToPage(page, baseOpts)
      applyWidgetRotation(cb.acroField, 0, rect, rotation)
      if (f.defaultChecked) cb.check()
    } else if (f.type === 'radio') {
      const rawGroup = sanitizeFieldName(f.name, 'radio_group')
      let entry = radioGroups.get(rawGroup)
      if (!entry) {
        const groupName = uniqueName(rawGroup, usedNames)
        const group = form.createRadioGroup(groupName)
        entry = {
          group,
          usedOptions: new Set(),
          selectedOption: null,
          required: false,
          readOnly: false,
          tooltip: '',
        }
        radioGroups.set(rawGroup, entry)
      }
      const optionName = uniqueName(
        f.optionValue || `option_${entry.usedOptions.size + 1}`,
        entry.usedOptions,
      )
      const widgetIdx = entry.group.acroField.getWidgets().length
      entry.group.addOptionToPage(optionName, page, baseOpts)
      applyWidgetRotation(entry.group.acroField, widgetIdx, rect, rotation)
      if (f.defaultChecked && !entry.selectedOption) entry.selectedOption = optionName
      if (f.required) entry.required = true
      if (f.readOnly) entry.readOnly = true
      if (f.tooltip && !entry.tooltip) entry.tooltip = f.tooltip
    } else if (f.type === 'dropdown') {
      const name = uniqueName(f.name || `dropdown_${i + 1}`, usedNames)
      const dd = form.createDropdown(name)
      const opts = normalizeOptions(f.options)
      const finalOpts = opts.length ? opts : ['Option 1']
      dd.setOptions(finalOpts)
      if (f.required) dd.enableRequired()
      if (f.readOnly) dd.enableReadOnly()
      setOptionalTooltip(dd.acroField, f.tooltip)
      dd.addToPage(page, { ...baseOpts, font })
      applyWidgetRotation(dd.acroField, 0, rect, rotation)
      if (f.fontSize) dd.setFontSize(Math.max(6, Math.min(72, Number(f.fontSize) || 12)))
      if (f.defaultValue && finalOpts.includes(f.defaultValue)) dd.select(f.defaultValue)
    } else if (f.type === 'signature') {
      const name = uniqueName(f.name || `signature_${i + 1}`, usedNames)
      addSignatureField(doc, form, page, rect, name, f, rotation)
    }

    onProgress?.(0.3 + (0.5 * (i + 1)) / fields.length, `Adding field ${i + 1} of ${fields.length}…`)
  }

  // Finalize radio groups (selection + flags).
  for (const entry of radioGroups.values()) {
    if (entry.selectedOption) {
      entry.group.select(entry.selectedOption)
    }
    if (entry.required) entry.group.enableRequired()
    if (entry.readOnly) entry.group.enableReadOnly()
    setOptionalTooltip(entry.group.acroField, entry.tooltip)
  }

  onProgress?.(0.88, 'Generating appearances…')
  form.updateFieldAppearances(font)

  onProgress?.(0.95, 'Saving PDF…')
  const bytes = await doc.save()
  onProgress?.(1, 'Done')
  return new Blob([bytes], { type: 'application/pdf' })
}
