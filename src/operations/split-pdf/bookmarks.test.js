import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib'
import { splitPdf } from './helpers.js'

describe('splitPdf with named destinations', () => {
  const text = (value) => PDFString.of(value)

  /** A four-page PDF with the bookmarks "One" (page 1) and "Two" (page 3), linked by `link`. */
  async function makeFile(link) {
    const doc = await PDFDocument.create()
    const refs = [1, 2, 3, 4].map(() => doc.addPage([200, 200]).ref)
    const { context, catalog } = doc
    const [outlines, one, two] = [context.nextRef(), context.nextRef(), context.nextRef()]
    const targets = link({ context, catalog, refs })
    context.assign(one, context.obj({ Title: text('One'), Parent: outlines, Next: two, ...targets[0] }))
    context.assign(two, context.obj({ Title: text('Two'), Parent: outlines, Prev: one, ...targets[1] }))
    context.assign(outlines, context.obj({ First: one, Last: two }))
    catalog.set(PDFName.of('Outlines'), outlines)
    const bytes = await doc.save()
    return { name: 'paper.pdf', arrayBuffer: async () => bytes }
  }

  const LINKS = {
    // What LaTeX with hyperref writes: GoTo actions and a name tree with several leaves.
    'a name tree with kids': ({ context, catalog, refs }) => {
      const leaf = (name, page) =>
        context.register(
          context.obj({
            Limits: [text(name), text(name)],
            Names: [text(name), context.register(context.obj({ D: [refs[page - 1], 'XYZ', 72, 700, null] }))],
          }),
        )
      const tree = context.register(context.obj({ Kids: [leaf('section.1', 1), leaf('section.2', 3)] }))
      catalog.set(PDFName.of('Names'), context.obj({ Dests: tree }))
      return ['section.1', 'section.2'].map((name) => ({ A: { S: 'GoTo', D: text(name) } }))
    },
    'names written as hex strings': ({ context, catalog, refs }) => {
      const names = [text('a'), [refs[0], 'Fit'], text('b'), [refs[2], 'Fit']]
      catalog.set(PDFName.of('Names'), context.obj({ Dests: { Names: names } }))
      return ['61', '62'].map((hex) => ({ Dest: PDFHexString.of(hex) }))
    },
    'the old Dests dictionary': ({ context, catalog, refs }) => {
      catalog.set(PDFName.of('Dests'), context.obj({ a: [refs[0], 'Fit'], b: { D: [refs[2], 'Fit'] } }))
      return ['a', 'b'].map((name) => ({ Dest: name }))
    },
    'an indirect destination array': ({ context, refs }) =>
      [0, 2].map((page) => ({ Dest: context.register(context.obj([refs[page], 'Fit'])) })),
  }

  it.each(Object.entries(LINKS))('follows %s', async (_name, link) => {
    const results = await splitPdf(await makeFile(link), { mode: 'bookmarks' })
    expect(results.map(({ filename }) => filename)).toEqual(['paper-01-One.pdf', 'paper-02-Two.pdf'])
    for (const { blob } of results) {
      expect((await PDFDocument.load(await blob.arrayBuffer())).getPageCount()).toBe(2)
    }
  })

  it('still skips a bookmark whose destination does not exist', async () => {
    const file = await makeFile(({ refs }) => [{ Dest: [refs[0], 'Fit'] }, { Dest: text('missing') }])
    const results = await splitPdf(file, { mode: 'bookmarks' })
    expect(results.map(({ filename }) => filename)).toEqual(['paper-01-One.pdf'])
  })
})
