import { describe, expect, it } from 'vitest'
import {
  PDFDocument,
  PDFName,
  PDFTextField,
  PDFCheckBox,
  PDFRadioGroup,
  PDFDropdown,
  PDFSignature,
  degrees,
} from 'pdf-lib'
import {
  clampFieldToPage,
  screenRectToPdfRect,
  toPdfUserRect,
  pdfTopLeftToPdfBottomLeft,
  createField,
  duplicateField,
  normalizeOptions,
  sanitizeFieldName,
  serializeLayout,
  parseLayout,
  applyFormFields,
  LAYOUT_FORMAT_KIND,
} from './helpers.js'

async function makeBlankPdf(pageCount = 1, width = 612, height = 792, rotationDeg = 0) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pageCount; i += 1) {
    const page = doc.addPage([width, height])
    if (rotationDeg) page.setRotation(degrees(rotationDeg))
  }
  return doc.save()
}

describe('make-pdf-fillable coordinate and naming helpers', () => {
  it('clamps fields inside page bounds and enforces minimum size', () => {
    expect(clampFieldToPage({ x: -10, y: 785, width: 5, height: 40 }, 612, 792)).toEqual({
      x: 0,
      y: 752,
      width: 10,
      height: 40,
    })
    expect(clampFieldToPage({ x: 500, y: 50, width: 900, height: 50 }, 612, 792)).toEqual({
      x: 0,
      y: 50,
      width: 612,
      height: 50,
    })
  })

  it('converts screen coordinates to PDF points', () => {
    const out = screenRectToPdfRect({ x: 100, y: 200, width: 50, height: 25 }, 600, 800, 300, 400)
    expect(out).toEqual({ x: 200, y: 400, width: 100, height: 50 })
  })

  it('converts top-left rects to bottom-left PDF user space for all rotations', () => {
    expect(pdfTopLeftToPdfBottomLeft({ x: 50, y: 100, width: 120, height: 30 }, 800)).toEqual({
      x: 50,
      y: 670,
      width: 120,
      height: 30,
    })

    const box = { x: 10, y: 20, width: 600, height: 800 }
    // 90° CW: viewport (800 x 600) maps vx -> y, vy -> x
    expect(toPdfUserRect({ x: 100, y: 50, width: 40, height: 20 }, box, 90)).toEqual({
      x: 60,
      y: 120,
      width: 20,
      height: 40,
    })
    // 180°: inverted X, forward Y from bottom
    expect(toPdfUserRect({ x: 100, y: 50, width: 40, height: 20 }, box, 180)).toEqual({
      x: 470,
      y: 70,
      width: 40,
      height: 20,
    })
    // 270° CW
    expect(toPdfUserRect({ x: 100, y: 50, width: 40, height: 20 }, box, 270)).toEqual({
      x: 540,
      y: 680,
      width: 20,
      height: 40,
    })
  })

  it('sanitizes field names and normalizes dropdown options', () => {
    expect(sanitizeFieldName(' first.name  here ')).toBe('first_name_here')
    expect(sanitizeFieldName('   ', 'fallback')).toBe('fallback')
    expect(normalizeOptions(' A \n\n B \n A \n C ')).toEqual(['A', 'B', 'C'])
  })

  it('generates unique names and groups radio buttons cleanly', () => {
    const t1 = createField('text', 0, { x: 10, y: 10 }, [], { widthPt: 600, heightPt: 800 })
    const t2 = createField('text', 0, { x: 20, y: 40 }, [t1], { widthPt: 600, heightPt: 800 })
    expect(t1.name).toBe('text_1')
    expect(t2.name).toBe('text_2')

    const r1 = createField('radio', 0, { x: 10, y: 80 }, [t1, t2])
    const r2 = createField('radio', 0, { x: 40, y: 80 }, [t1, t2, r1])
    expect(r1.name).toBe('radio_group_1')
    expect(r2.name).toBe('radio_group_1')
    expect(r1.optionValue).toBe('option_1')
    expect(r2.optionValue).toBe('option_2')

    const r3 = duplicateField({ ...r1, defaultChecked: true }, [r1, r2])
    expect(r3.name).toBe('radio_group_1')
    expect(r3.optionValue).toBe('option_3')
    expect(r3.defaultChecked).toBe(false)
  })
})

describe('layout serialization', () => {
  it('round-trips a layout JSON template and skips out-of-range pages', () => {
    const fields = [
      createField('text', 0, { x: 40, y: 60, width: 160, height: 24 }, []),
      createField('checkbox', 0, { x: 40, y: 100 }, []),
      createField('radio', 1, { x: 40, y: 140 }, []),
      createField('dropdown', 0, { x: 40, y: 180 }, []),
      createField('signature', 2, { x: 40, y: 240 }, []),
    ]
    fields[0].name = 'full_name'
    fields[0].required = true
    fields[1].defaultChecked = true
    fields[3].options = ['Red', 'Blue']
    fields[3].defaultValue = 'Blue'

    const json = serializeLayout(fields)
    const parsedRaw = JSON.parse(json)
    expect(parsedRaw.kind).toBe(LAYOUT_FORMAT_KIND)
    expect(parsedRaw.fields).toHaveLength(5)

    const { fields: loaded, skippedOutOfRange } = parseLayout(json, 2)
    expect(skippedOutOfRange).toBe(1)
    expect(loaded).toHaveLength(4)
    expect(loaded[0].name).toBe('full_name')
    expect(loaded[0].required).toBe(true)
    expect(loaded[1].defaultChecked).toBe(true)
    expect(loaded[3].options).toEqual(['Red', 'Blue'])
    expect(loaded[3].defaultValue).toBe('Blue')
  })

  it('rejects malformed or unsupported layout templates', () => {
    expect(() => parseLayout('{bad json')).toThrow('Could not parse layout JSON')
    expect(() => parseLayout('{}')).toThrow('Invalid layout file')
    expect(() => parseLayout(JSON.stringify({ kind: 'other', fields: [] }))).toThrow(
      'Unrecognized layout file format',
    )
    expect(() =>
      parseLayout(
        JSON.stringify({ fields: [{ type: 'sparkle', pageIndex: 0, x: 0, y: 0, width: 10, height: 10 }] }),
      ),
    ).toThrow('Unsupported field type')
    expect(() =>
      parseLayout(
        JSON.stringify({ fields: [{ type: 'text', pageIndex: 0, x: 0, y: 0, width: 0, height: 20 }] }),
      ),
    ).toThrow('positive width and height')
  })
})

describe('applyFormFields', () => {
  it('writes real text, checkbox, mutually exclusive radio, dropdown, and signature AcroForm fields', async () => {
    const pdfBytes = await makeBlankPdf(2)
    const fields = [
      {
        type: 'text',
        pageIndex: 0,
        x: 50,
        y: 60,
        width: 200,
        height: 40,
        name: 'applicant_name',
        defaultValue: 'Jane Doe',
        fontSize: 12,
        multiline: true,
        required: true,
        readOnly: false,
        tooltip: 'Enter your full name',
      },
      {
        type: 'checkbox',
        pageIndex: 0,
        x: 50,
        y: 120,
        width: 18,
        height: 18,
        name: 'agree_terms',
        defaultChecked: true,
        required: true,
        readOnly: false,
      },
      {
        type: 'radio',
        pageIndex: 0,
        x: 50,
        y: 160,
        width: 18,
        height: 18,
        name: 'plan',
        optionValue: 'free',
        defaultChecked: false,
      },
      {
        type: 'radio',
        pageIndex: 1,
        x: 80,
        y: 160,
        width: 18,
        height: 18,
        name: 'plan',
        optionValue: 'pro',
        defaultChecked: true,
        required: true,
      },
      {
        type: 'dropdown',
        pageIndex: 0,
        x: 50,
        y: 200,
        width: 180,
        height: 26,
        name: 'country',
        options: ['India', 'Canada', 'Japan'],
        defaultValue: 'India',
        fontSize: 11,
      },
      {
        type: 'signature',
        pageIndex: 1,
        x: 50,
        y: 500,
        width: 220,
        height: 55,
        name: 'applicant_signature',
        required: true,
        tooltip: 'Sign here',
      },
    ]

    const blob = await applyFormFields(pdfBytes, fields)
    expect(blob.type).toBe('application/pdf')

    const reloaded = await PDFDocument.load(await blob.arrayBuffer())
    const form = reloaded.getForm()
    const allFields = form.getFields()
    expect(allFields).toHaveLength(5)

    const tf = form.getField('applicant_name')
    expect(tf).toBeInstanceOf(PDFTextField)
    expect(tf.getText()).toBe('Jane Doe')
    expect(tf.isMultiline()).toBe(true)
    expect(tf.isRequired()).toBe(true)
    expect(tf.acroField.dict.get(PDFName.of('TU')).decodeText()).toBe('Enter your full name')

    const cb = form.getField('agree_terms')
    expect(cb).toBeInstanceOf(PDFCheckBox)
    expect(cb.isChecked()).toBe(true)
    expect(cb.isRequired()).toBe(true)

    const rg = form.getField('plan')
    expect(rg).toBeInstanceOf(PDFRadioGroup)
    expect(rg.getOptions()).toEqual(['free', 'pro'])
    expect(rg.getSelected()).toBe('pro')
    expect(rg.isRequired()).toBe(true)
    expect(rg.acroField.getWidgets()).toHaveLength(2)
    // Switching selection in the group updates exclusively.
    rg.select('free')
    expect(rg.getSelected()).toBe('free')

    const dd = form.getField('country')
    expect(dd).toBeInstanceOf(PDFDropdown)
    expect(dd.getOptions()).toEqual(['India', 'Canada', 'Japan'])
    expect(dd.getSelected()).toEqual(['India'])

    const sig = form.getField('applicant_signature')
    expect(sig).toBeInstanceOf(PDFSignature)
    expect(sig.isRequired()).toBe(true)
    expect(sig.acroField.dict.get(PDFName.of('TU')).decodeText()).toBe('Sign here')
  })

  it('preserves existing AcroForm fields and avoids name collisions', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([600, 800])
    const existing = doc.getForm().createTextField('email')
    existing.setText('existing@example.com')
    existing.addToPage(page, { x: 20, y: 700, width: 200, height: 24 })
    const origBytes = await doc.save()

    const blob = await applyFormFields(origBytes, [
      { type: 'text', pageIndex: 0, x: 20, y: 120, width: 200, height: 24, name: 'email' },
      { type: 'text', pageIndex: 0, x: 20, y: 160, width: 200, height: 24, name: 'email' },
    ])

    const reloaded = await PDFDocument.load(await blob.arrayBuffer())
    const form = reloaded.getForm()
    const names = form.getFields().map((f) => f.getName())
    expect(names).toEqual(['email', 'email_2', 'email_3'])
    expect(form.getTextField('email').getText()).toBe('existing@example.com')
  })

  it('places fields cleanly on rotated pages', async () => {
    const pdfBytes = await makeBlankPdf(1, 600, 800, 90)
    const blob = await applyFormFields(pdfBytes, [
      { type: 'text', pageIndex: 0, x: 100, y: 50, width: 140, height: 24, name: 'rot_field' },
    ])
    const reloaded = await PDFDocument.load(await blob.arrayBuffer())
    const widget = reloaded.getForm().getTextField('rot_field').acroField.getWidgets()[0]
    const rect = widget.getRectangle()
    expect(rect.x).toBeCloseTo(50, 1)
    expect(rect.y).toBeCloseTo(100, 1)
    expect(rect.width).toBeCloseTo(24, 1)
    expect(rect.height).toBeCloseTo(140, 1)
  })

  it('rejects empty field list and corrupted PDF bytes', async () => {
    const pdfBytes = await makeBlankPdf(1)
    await expect(applyFormFields(pdfBytes, [])).rejects.toThrow('Add at least one form field')
    await expect(
      applyFormFields(new Uint8Array([1, 2, 3, 4]), [
        { type: 'text', pageIndex: 0, x: 10, y: 10, width: 100, height: 24, name: 'a' },
      ]),
    ).rejects.toThrow('Could not read this PDF')
  })
})
