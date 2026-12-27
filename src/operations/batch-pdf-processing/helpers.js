import { baseName } from '../../lib/format.js'
import { compressPdf } from '../compress-pdf/helpers.js'
import { grayscalePdf } from '../grayscale-pdf/helpers.js'
import { rotatePdf } from '../rotate-pdf/helpers.js'
import { addWatermark } from '../watermark-pdf/helpers.js'
import { addPageNumbers } from '../page-numbers-pdf/helpers.js'
import { stampPdf } from '../pdf-stamp/helpers.js'
import { zipFiles } from '../zip-files/helpers.js'

// Runs the existing PDF helper for one file.
async function processSingleFile(file, operation, options, onProgress) {
    const name = baseName(file.name)

    switch (operation) {
        case 'compress-pdf': {
            const result = await compressPdf(file, options, onProgress)

            return {
                blob: result.blob,
                filename: `${name}-compressed.pdf`,
            }
        }

        case 'grayscale-pdf': {
            const result = await grayscalePdf(file, onProgress)

            return {
                blob: result.blob,
                filename: result.filename || `${name}-grayscale.pdf`,
            }
        }

        case 'rotate-pdf': {
            const blob = await rotatePdf(file, options, onProgress)

            return {
                blob,
                filename: `${name}-rotated.pdf`,
            }
        }

        case 'watermark-pdf': {
            const watermarkOptions = {
                ...options,
                fontSize: Number(options.fontSize),
                opacity: Number(options.opacity),
                angle: Number(options.angle),
            }

            const blob = await addWatermark(
                file,
                watermarkOptions,
                onProgress,
            )

            return {
                blob,
                filename: `${name}-watermarked.pdf`,
            }
        }

        case 'page-numbers-pdf': {
            const blob = await addPageNumbers(file, options, onProgress)

            return {
                blob,
                filename: `${name}-numbered.pdf`,
            }
        }

        case 'pdf-stamp': {
            const blob = await stampPdf(file, options, onProgress)

            return {
                blob,
                filename: `${name}-stamped.pdf`,
            }
        }

        default:
            throw new Error(`Unsupported operation: ${operation}`)
    }
}

// Avoid overwriting files that have the same output filename.
function getUniqueFilename(filename, usedNames) {
    if (!usedNames.has(filename)) {
        usedNames.add(filename)
        return filename
    }

    const extensionIndex = filename.lastIndexOf('.')
    const name = filename.slice(0, extensionIndex)
    const extension = filename.slice(extensionIndex)

    let counter = 2
    let candidate = `${name} (${counter})${extension}`

    while (usedNames.has(candidate)) {
        counter += 1
        candidate = `${name} (${counter})${extension}`
    }

    usedNames.add(candidate)
    return candidate
}

// Processes files sequentially and keeps individual failures isolated.
export async function processBatch(files, operation, options, onProgress, onFileUpdate) {
    if (!files?.length) {
        throw new Error('Select at least one PDF file.')
    }

    if (
        operation === 'pdf-stamp' &&
        !options.header?.trim() &&
        !options.footer?.trim() &&
        !options.batesPrefix?.trim()
    ) {
        throw new Error('Add a header, footer, or Bates prefix before processing.')
    }

    const successfulFiles = []
    const successfulSourceFiles = []
    const failures = []
    const usedNames = new Set()

    for (let index = 0; index < files.length; index += 1) {
        const file = files[index]

        onFileUpdate?.({
            index,
            name: file.name,
            status: 'processing',
            error: null,
        })

        try {
            const result = await processSingleFile(
                file,
                operation,
                options,
                (value, message) => {
                    const fileProgress =
                        typeof value === 'number' ? Math.max(0, Math.min(1, value)) : 0

                    const overallProgress = (index + fileProgress) / files.length

                    onProgress?.(
                        overallProgress,
                        `File ${index + 1}/${files.length}: ${file.name}${message ? ` — ${message}` : ''}`,
                    )
                },
            )

            const filename = getUniqueFilename(result.filename, usedNames)

            successfulFiles.push({
                filename,
                blob: result.blob,
            })

            successfulSourceFiles.push(file)

            onFileUpdate?.({
                index,
                name: file.name,
                status: 'success',
                outputName: filename,
                error: null,
            })
        } catch (error) {
            const message = error?.message || 'Processing failed.'

            failures.push({
                name: file.name,
                error: message,
            })

            onFileUpdate?.({
                index,
                name: file.name,
                status: 'error',
                error: message,
            })
        }

        onProgress?.(
            (index + 1) / files.length,
            `Finished ${index + 1} of ${files.length} files`,
        )
    }

    let zipBlob = null

    if (successfulFiles.length > 0) {
        zipBlob = await zipFiles(successfulFiles)
    }

    return {
        successfulFiles,
        successfulSourceFiles,
        failures,
        zipBlob,
    }
}
