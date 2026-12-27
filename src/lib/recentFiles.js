const DB_NAME = 'doxdock-recent-files'
const DB_VERSION = 1
const STORE_NAME = 'recentFiles'

export const RECENT_FILES_LIMIT = 20
export const RECENT_FILES_MAX_BYTES = 100 * 1024 * 1024
export const RECENT_FILES_TTL_MS = 7 * 24 * 60 * 60 * 1000

let dbPromise

function requestResult(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
}

function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () =>
            reject(transaction.error || new Error('IndexedDB transaction aborted'))
    })
}

function createId() {
    if (globalThis.crypto?.randomUUID) {
        return globalThis.crypto.randomUUID()
    }

    return `recent-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/**
 * Open the local IndexedDB database.
 * The database is never sent to a server.
 */
export function openRecentFilesDB() {
    if (!globalThis.indexedDB) {
        return Promise.reject(new Error('IndexedDB is not available in this browser.'))
    }

    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION)

            request.onupgradeneeded = () => {
                const db = request.result

                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'id' })
                }
            }

            request.onsuccess = () => {
                const db = request.result

                db.onversionchange = () => {
                    db.close()
                    dbPromise = null
                }

                resolve(db)
            }

            request.onerror = () => {
                dbPromise = null
                reject(request.error)
            }

            request.onblocked = () => {
                dbPromise = null
                reject(new Error('Recent files database upgrade is blocked.'))
            }
        })
    }

    return dbPromise
}

/**
 * Remove expired entries and enforce count and total-size limits.
 * Oldest entries are removed first.
 */
export async function pruneRecentFiles({ now = Date.now() } = {}) {
    const db = await openRecentFilesDB()
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const done = transactionDone(transaction)
    const store = transaction.objectStore(STORE_NAME)

    const request = store.getAll()

    request.onsuccess = () => {
        const records = request.result
        const active = records
            .filter((record) => now - record.lastOpened < RECENT_FILES_TTL_MS)
            .sort((a, b) => b.lastOpened - a.lastOpened)

        let totalBytes = 0
        let kept = 0

        for (const record of active) {
            const withinCount = kept < RECENT_FILES_LIMIT
            const withinSize = totalBytes + record.size <= RECENT_FILES_MAX_BYTES

            if (withinCount && withinSize) {
                totalBytes += record.size
                kept += 1
            } else {
                store.delete(record.id)
            }
        }

        const activeIds = new Set(active.map((record) => record.id))

        for (const record of records) {
            if (!activeIds.has(record.id)) {
                store.delete(record.id)
            }
        }
    }

    await done
}

/**
 * Store a recently processed source file.
 */

export async function addRecentFile(file, operationId, { now = Date.now() } = {}) {
    if (!(file instanceof File)) {
        throw new TypeError('A valid File is required.')
    }

    if (!operationId || typeof operationId !== 'string') {
        throw new TypeError('A valid operation ID is required.')
    }

    if (file.size > RECENT_FILES_MAX_BYTES) {
        throw new RangeError('This file exceeds the recent files storage limit.')
    }

    const db = await openRecentFilesDB()
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const done = transactionDone(transaction)
    const store = transaction.objectStore(STORE_NAME)
    const request = store.getAll()

    request.onsuccess = () => {
        const records = request.result

        const existing = records.find(
            (item) =>
                item.name === file.name &&
                item.size === file.size &&
                item.lastModified === file.lastModified,
        )

        const record = {
            id: existing?.id || createId(),
            name: file.name,
            size: file.size,
            type: file.type || 'application/octet-stream',
            lastModified: file.lastModified,
            operationId,
            lastOpened: now,
            file,
        }

        const active = records
            .filter((item) => now - item.lastOpened < RECENT_FILES_TTL_MS)
            .filter((item) => item.id !== record.id)
            .sort((a, b) => b.lastOpened - a.lastOpened)

        const candidates = [record, ...active]
        const keepIds = new Set()
        let totalBytes = 0
        let kept = 0

        for (const item of candidates) {
            if (
                kept < RECENT_FILES_LIMIT &&
                totalBytes + item.size <= RECENT_FILES_MAX_BYTES
            ) {
                keepIds.add(item.id)
                totalBytes += item.size
                kept++
            }
        }

        for (const item of records) {
            if (!keepIds.has(item.id)) {
                store.delete(item.id)
            }
        }

        if (keepIds.has(record.id)) {
            store.put(record)
        }
    }

    await done
}

/**
 * Return recent files, newest first.
 */
export async function getRecentFiles({ now = Date.now() } = {}) {
    await pruneRecentFiles({ now })

    const db = await openRecentFilesDB()
    const transaction = db.transaction(STORE_NAME, 'readonly')
    const done = transactionDone(transaction)
    const request = transaction.objectStore(STORE_NAME).getAll()
    const records = await requestResult(request)

    await done

    // Reconstruct a proper File from the stored blob + metadata. IndexedDB's
    // structured clone does not preserve a File's name on every engine (e.g.
    // Node 22 in CI returns it without a name), so rebuild it from the fields
    // we stored explicitly. This keeps record.file.name reliable everywhere.
    return records
        .map((record) => ({
            ...record,
            file:
                record.file instanceof File && record.file.name
                    ? record.file
                    : new File([record.file], record.name, {
                          type: record.type,
                          lastModified: record.lastModified,
                      }),
        }))
        .sort((a, b) => b.lastOpened - a.lastOpened)
}

/**
 * Delete one recent file.
 */
export async function deleteRecentFile(id) {
    const db = await openRecentFilesDB()
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const done = transactionDone(transaction)

    transaction.objectStore(STORE_NAME).delete(id)

    await done
}

/**
 * Clear all recent files immediately.
 */
export async function clearRecentFiles() {
    const db = await openRecentFilesDB()
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const done = transactionDone(transaction)

    transaction.objectStore(STORE_NAME).clear()

    await done
}