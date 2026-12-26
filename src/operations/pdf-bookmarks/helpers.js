import {
  PDFName,
  PDFString,
} from 'pdf-lib';

/**
 * Count a bookmark and all its descendants.
 */
export function countBookmarks(bookmarks = []) {
  return bookmarks.reduce(
    (total, bookmark) =>
      total + 1 + countBookmarks(bookmark.children || []),
    0,
  );
}

/**
 * Validate the bookmark tree before writing it.
 */
export function validateBookmarks(bookmarks, pageCount) {
  if (!Array.isArray(bookmarks)) {
    throw new Error('Bookmarks must be an array.');
  }

  for (const bookmark of bookmarks) {
    if (!bookmark.title?.trim()) {
      throw new Error('Every bookmark must have a title.');
    }

    if (
      !Number.isInteger(bookmark.pageIndex) ||
      bookmark.pageIndex < 0 ||
      bookmark.pageIndex >= pageCount
    ) {
      throw new Error(`Invalid page for bookmark "${bookmark.title}".`);
    }

    validateBookmarks(bookmark.children || [], pageCount);
  }
}


/**
 * Read the internal page bookmarks from a PDF.
 * External URL bookmarks are counted separately because they
 * cannot be represented as page targets in the current editor.
 */
export async function readPdfBookmarks(file) {
  const { loadPdf } = await import('../../lib/pdfjs.js')
  const data = await file.arrayBuffer()
  const pdf = await loadPdf(data)

  let unsupportedCount = 0
  let nextId = 1

  try {
    const outline = await pdf.getOutline()

    if (!outline) {
      return { bookmarks: [], unsupportedCount }
    }


    async function readLevel(items) {
      const bookmarks = []

      for (const item of items) {
        // Read children first so they aren't lost if this entry
        // has an unsupported or invalid destination.
        const children = await readLevel(item.items || [])

        if (item.url || !item.dest) {
          unsupportedCount++
          bookmarks.push(...children)
          continue
        }

        try {
          const destination =
            typeof item.dest === 'string'
              ? await pdf.getDestination(item.dest)
              : item.dest

          if (!destination?.[0]) {
            unsupportedCount++
            bookmarks.push(...children)
            continue
          }

          const pageIndex = await pdf.getPageIndex(destination[0])

          if (pageIndex < 0 || pageIndex >= pdf.numPages) {
            unsupportedCount++
            bookmarks.push(...children)
            continue
          }

          bookmarks.push({
            id: `bookmark-${nextId++}`,
            title: item.title || 'Untitled bookmark',
            pageIndex,
            children,
          })
        } catch {
          unsupportedCount++
          bookmarks.push(...children)
        }
      }

      return bookmarks
    }


    const bookmarks = await readLevel(outline)

    return { bookmarks, unsupportedCount }
  } finally {
    await pdf.loadingTask.destroy()
  }
}


/**
 * Write a bookmark tree into an existing PDF document.
 * Original pages are preserved.
 */
export function writeBookmarks(pdfDoc, bookmarks) {
  const pages = pdfDoc.getPages();
  const context = pdfDoc.context;
  const catalog = pdfDoc.catalog;

  validateBookmarks(bookmarks, pages.length);

  const outlinesKey = PDFName.of('Outlines');

  if (bookmarks.length === 0) {
    catalog.dict.delete(outlinesKey);
    return;
  }

  const root = context.obj({
    Type: PDFName.of('Outlines'),
    Count: countBookmarks(bookmarks),
  });

  const rootRef = context.register(root);

  function buildLevel(items, parentRef) {
    const nodes = items.map((bookmark) => {
      const node = context.obj({
        Title: PDFString.of(bookmark.title.trim()),
        Parent: parentRef,
        Dest: [
          pages[bookmark.pageIndex].ref,
          PDFName.of('Fit'),
        ],
      });

      return {
        bookmark,
        node,
        ref: context.register(node),
      };
    });

    nodes.forEach((entry, index) => {
      if (index > 0) {
        entry.node.set(
          PDFName.of('Prev'),
          nodes[index - 1].ref,
        );
      }

      if (index < nodes.length - 1) {
        entry.node.set(
          PDFName.of('Next'),
          nodes[index + 1].ref,
        );
      }

      const children = entry.bookmark.children || [];

      if (children.length > 0) {
        const childRefs = buildLevel(children, entry.ref);

        entry.node.set(PDFName.of('First'), childRefs.first);
        entry.node.set(PDFName.of('Last'), childRefs.last);
        entry.node.set(
          PDFName.of('Count'),
          context.obj(countBookmarks(children)),
        );
      }
    });

    return {
      first: nodes[0]?.ref,
      last: nodes[nodes.length - 1]?.ref,
    };
  }

  const topLevel = buildLevel(bookmarks, rootRef);

  root.set(PDFName.of('First'), topLevel.first);
  root.set(PDFName.of('Last'), topLevel.last);

  catalog.dict.set(outlinesKey, rootRef);
}
