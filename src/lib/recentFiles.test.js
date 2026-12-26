
import { beforeEach, describe, expect, it } from 'vitest'
import {
    addRecentFile,
    getRecentFiles,
    deleteRecentFile,
    clearRecentFiles,
    RECENT_FILES_LIMIT,
    RECENT_FILES_TTL_MS,
    RECENT_FILES_MAX_BYTES,
} from './recentFiles.js'

function createFile(name, size = 100, lastModified = 1000) {
    return new File(
        [new Uint8Array(size)],
        name,
        {
            type: 'application/pdf',
            lastModified,
        },
    )
}

describe('recentFiles', () => {
    beforeEach(async () => {
        await clearRecentFiles()
    })

    it('stores and retrieves a file with its metadata', async () => {
        const file = createFile('document.pdf')
        const now = 1000000

        await addRecentFile(file, 'compress-pdf', { now })

        const records = await getRecentFiles({ now })

        expect(records).toHaveLength(1)
        expect(records[0].name).toBe('document.pdf')
        expect(records[0].size).toBe(100)
        expect(records[0].type).toBe('application/pdf')
        expect(records[0].operationId).toBe('compress-pdf')
        expect(records[0].lastOpened).toBe(now)
        expect(records[0].file.name).toBe('document.pdf')
    })

    it('stores multiple files', async () => {
        await addRecentFile(createFile('a.pdf'), 'compress-pdf')
        await addRecentFile(createFile('b.pdf'), 'rotate-pdf')

        const records = await getRecentFiles()

        expect(records).toHaveLength(2)
    })

    it('updates an existing file instead of creating a duplicate', async () => {
        const file = createFile('document.pdf')

        await addRecentFile(file, 'compress-pdf', { now: 1000 })
        await addRecentFile(file, 'rotate-pdf', { now: 2000 })

        const records = await getRecentFiles({ now: 2000 })

        expect(records).toHaveLength(1)
        expect(records[0].name).toBe('document.pdf')
        expect(records[0].operationId).toBe('rotate-pdf')
        expect(records[0].lastOpened).toBe(2000)
    })

    it('keeps files with the same name but different lastModified values', async () => {
        const firstFile = new File(
            ['first content'],
            'document.pdf',
            {
                type: 'application/pdf',
                lastModified: 1000,
            },
        )

        const secondFile = new File(
            ['second content'],
            'document.pdf',
            {
                type: 'application/pdf',
                lastModified: 2000,
            },
        )

        await addRecentFile(firstFile, 'compress-pdf', { now: 3000 })
        await addRecentFile(secondFile, 'rotate-pdf', { now: 4000 })

        const records = await getRecentFiles({ now: 4000 })

        expect(records).toHaveLength(2)
    })

    it('returns newest files first', async () => {
        await addRecentFile(createFile('old.pdf'), 'compress-pdf', {
            now: 1000,
        })

        await addRecentFile(createFile('new.pdf'), 'rotate-pdf', {
            now: 2000,
        })

        const records = await getRecentFiles({ now: 2000 })

        expect(records[0].name).toBe('new.pdf')
        expect(records[1].name).toBe('old.pdf')
    })

    it('removes expired files automatically', async () => {
        const now = 100000000

        await addRecentFile(createFile('expired.pdf'), 'compress-pdf', {
            now: now - RECENT_FILES_TTL_MS - 1,
        })

        await addRecentFile(createFile('active.pdf'), 'rotate-pdf', {
            now,
        })

        const records = await getRecentFiles({ now })

        expect(records).toHaveLength(1)
        expect(records[0].name).toBe('active.pdf')
    })

    it('enforces the maximum file count', async () => {
        const now = 1000000

        for (let i = 0; i < RECENT_FILES_LIMIT + 2; i++) {
            await addRecentFile(
                createFile(`file-${i}.pdf`),
                'compress-pdf',
                { now: now + i },
            )
        }

        const records = await getRecentFiles({
            now: now + RECENT_FILES_LIMIT + 1,
        })

        expect(records).toHaveLength(RECENT_FILES_LIMIT)
        expect(records[0].name).toBe(`file-${RECENT_FILES_LIMIT + 1}.pdf`)
    })

    it('deletes an individual file', async () => {
        await addRecentFile(createFile('a.pdf'), 'compress-pdf')
        await addRecentFile(createFile('b.pdf'), 'rotate-pdf')

        const records = await getRecentFiles()
        await deleteRecentFile(records[0].id)

        const remaining = await getRecentFiles()

        expect(remaining).toHaveLength(1)
        expect(remaining[0].name).not.toBe(records[0].name)
    })

    it('clears the complete history', async () => {
        await addRecentFile(createFile('a.pdf'), 'compress-pdf')
        await addRecentFile(createFile('b.pdf'), 'rotate-pdf')

        await clearRecentFiles()

        const records = await getRecentFiles()

        expect(records).toHaveLength(0)
    })

    it('rejects invalid operation IDs', async () => {
        await expect(
            addRecentFile(createFile('a.pdf'), ''),
        ).rejects.toThrow('A valid operation ID is required.')
    })

    it('enforces the maximum aggregate storage size', async () => {
        const now = 1000000

        const older = createFile('older.pdf', 1)
        Object.defineProperty(older, 'size', {
            value: 60 * 1024 * 1024,
        })

        const newer = createFile('newer.pdf', 1)
        Object.defineProperty(newer, 'size', {
            value: 50 * 1024 * 1024,
        })

        await addRecentFile(older, 'compress-pdf', { now })
        await addRecentFile(newer, 'rotate-pdf', { now: now + 1 })

        const records = await getRecentFiles({ now: now + 1 })

        expect(
            records.reduce((total, record) => total + record.size, 0),
        ).toBeLessThanOrEqual(RECENT_FILES_MAX_BYTES)

        expect(records.map((record) => record.name)).toEqual(['newer.pdf'])
    })
    it('rejects files larger than the maximum storage size', async () => {
        const file = createFile('large.pdf', RECENT_FILES_MAX_BYTES + 1)

        await expect(
            addRecentFile(file, 'compress-pdf'),
        ).rejects.toThrow('This file exceeds the recent files storage limit.')
    })

    it('rejects non-File inputs', async () => {
        await expect(
            addRecentFile({ name: 'fake.pdf', size: 100 }, 'compress-pdf'),
        ).rejects.toThrow('A valid File is required.')
    })
})
