
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocalStorage } from './useLocalStorage.js'
import {
    addRecentFile,
    getRecentFiles,
    deleteRecentFile,
    clearRecentFiles,
} from '../lib/recentFiles.js'

export function useRecentFiles() {
    const [enabled, setEnabled] = useLocalStorage(
        'doxdock:recentFilesEnabled',
        false,
    )

    const [files, setFiles] = useState([])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState(null)

    // Serialize storage operations to prevent toggle races.
    const storageQueue = useRef(Promise.resolve())
    const enabledRef = useRef(enabled)



    const queueOperation = useCallback((operation) => {
        const next = storageQueue.current.then(operation)

        // Keep the queue usable even if an operation fails.
        storageQueue.current = next.catch(() => { })

        return next
    }, [])

    useEffect(() => {
        enabledRef.current = enabled
    }, [enabled])
    const refresh = useCallback(async () => {
        if (!enabledRef.current) {
            setFiles([])
            return
        }

        setLoading(true)
        setError(null)

        try {
            const records = await queueOperation(() => {
                if (!enabledRef.current) return []
                return getRecentFiles()
            })

            if (enabledRef.current) {
                setFiles(records)
            }
        } catch (err) {
            setError(err?.message || 'Unable to load recent files.')
        } finally {
            setLoading(false)
        }
    }, [queueOperation])

    useEffect(() => {
        refresh()
    }, [refresh, enabled])

    const trackFiles = useCallback(async (selectedFiles, operationId) => {
        if (!enabledRef.current) return

        try {
            await queueOperation(async () => {
                // Check again after waiting for previous operations.
                if (!enabledRef.current) return

                for (const file of selectedFiles) {
                    await addRecentFile(file, operationId)
                }
            })

            if (enabledRef.current) {
                await refresh()
            }
        } catch (err) {
            setError(err?.message || 'Unable to save recent files.')
        }
    }, [queueOperation, refresh])

    const removeFile = useCallback(async (id) => {
        if (!enabledRef.current) return

        try {
            await queueOperation(() => {
                if (!enabledRef.current) return
                return deleteRecentFile(id)
            })
            await refresh()
        } catch (err) {
            setError(err?.message || 'Unable to delete recent file.')
        }
    }, [queueOperation, refresh])
    const clearHistory = useCallback(async () => {
        try {
            await queueOperation(() => clearRecentFiles())
            setFiles([])
            setError(null)
        } catch (err) {
            setError(err?.message || 'Unable to clear recent files.')
        }
    }, [queueOperation])

    const toggleEnabled = useCallback(async (nextEnabled) => {
        enabledRef.current = nextEnabled
        setEnabled(nextEnabled)

        if (!nextEnabled) {
            setFiles([])
            setError(null)

            try {
                await queueOperation(() => clearRecentFiles())
            } catch (err) {
                setError(err?.message || 'Unable to clear recent files.')
            }
        }
    }, [queueOperation, setEnabled])

    return {
        enabled,
        files,
        loading,
        error,
        toggleEnabled,
        trackFiles,
        removeFile,
        clearHistory,
        refresh,
    }
}
