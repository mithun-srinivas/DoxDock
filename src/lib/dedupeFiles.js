// Shared file-batch de-duplication for the "add files" flows.

// Cache of computed SHA-256 hex digests keyed by the File object, so the same
// File is never hashed twice across calls.
const hashCache = new WeakMap()

async function sha256Hex(file) {
  if (!crypto?.subtle?.digest) {
    throw new Error('Web Crypto (crypto.subtle) is not available in this browser.')
  }
  const cached = hashCache.get(file)
  if (cached) return cached

  let buffer
  try {
    buffer = await file.arrayBuffer()
  } catch (err) {
    throw new Error(`Could not read "${file.name}" for duplicate detection.`, { cause: err })
  }
  let digest
  try {
    digest = await crypto.subtle.digest('SHA-256', buffer)
  } catch (err) {
    throw new Error(`Could not hash "${file.name}" for duplicate detection.`, { cause: err })
  }
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  hashCache.set(file, hex)
  return hex
}

/**
 * Split an incoming batch into the files worth adding and a count of the ones
 * skipped as duplicates.
 *
 * A file is a *potential* duplicate only when both its filename AND its byte
 * size match a file already in `existing` or an earlier file in the same batch.
 * Potential duplicates are then verified by SHA-256 content hashing:
 *   - identical hash  => duplicate, skipped
 *   - different hash  => accepted (different content)
 * Files with differing filename or size are never hashed and always accepted,
 * preserving the original identity policy.
 *
 * Hashes are computed lazily and sequentially (one file at a time) to avoid
 * loading every large file into memory at once, and cached in a WeakMap.
 *
 * @param {File[]} existing - files already in the list
 * @param {File[]} incoming - the newly selected batch
 * @returns {Promise<{ unique: File[], skipped: number }>}
 */
export async function dedupeFiles(existing, incoming) {
  const existingByKey = new Map()
  for (const f of existing || []) {
    const key = `${f.name}:${f.size}`
    if (!existingByKey.has(key)) existingByKey.set(key, [])
    existingByKey.get(key).push(f)
  }

  const batchByKey = new Map()
  const hashesByKey = new Map()

  const unique = []
  let skipped = 0

  for (const file of incoming || []) {
    const key = `${file.name}:${file.size}`
    const hasCollision = existingByKey.has(key) || batchByKey.has(key)

    if (!hasCollision) {
      unique.push(file)
      if (!batchByKey.has(key)) batchByKey.set(key, [])
      batchByKey.get(key).push(file)
      continue
    }

    // Potential duplicate: verify by content hash.
    const fileHash = await sha256Hex(file)

    if (!hashesByKey.has(key)) {
      hashesByKey.set(key, new Set())
      const group = existingByKey.get(key) || []
      for (const f of group) {
        const h = await sha256Hex(f)
        hashesByKey.get(key).add(h)
      }
    }
    const batchGroup = batchByKey.get(key) || []
    for (const f of batchGroup) {
      const h = await sha256Hex(f)
      hashesByKey.get(key).add(h)
    }

    const hashes = hashesByKey.get(key)
    if (hashes.has(fileHash)) {
      skipped += 1
      continue
    }
    hashes.add(fileHash)
    unique.push(file)
    if (!batchByKey.has(key)) batchByKey.set(key, [])
    batchByKey.get(key).push(file)
  }

  return { unique, skipped }
}

/**
 * Run content deduplication with revision-change retry logic.
 *
 * Repeatedly snapshots `getRevision()` immediately before each dedupe attempt,
 * reads the latest files via `getFiles()`, and runs `dedupeFiles` against them.
 * If the revision changed while hashing was in flight, the attempt is discarded
 * and retried against the freshest list. A result is only accepted when the
 * revision is unchanged for the whole duration of a single attempt.
 *
 * Returns the dedupe result once a stable attempt completes. Throws if
 * `maxAttempts` are exhausted without a stable result (so callers can surface a
 * user-facing error instead of silently dropping incoming files).
 *
 * @param {Object} options
 * @param {() => File[]} options.getFiles - latest file list
 * @param {() => number} options.getRevision - current file-list revision
 * @param {File[]} options.incoming - newly selected files to deduplicate
 * @param {(existing: File[], incoming: File[]) => Promise<{ unique: File[], skipped: number }>} [options.dedupe]
 *   dedupe function to invoke (defaults to the module's dedupeFiles)
 * @param {number} [options.maxAttempts=10] - max attempts before giving up
 * @returns {Promise<{ unique: File[], skipped: number }>}
 */
export async function dedupeWithRetry({
  getFiles,
  getRevision,
  incoming,
  dedupe = dedupeFiles,
  maxAttempts = 10,
}) {
  let attempts = 0
  let result
  let stable = false

  while (attempts < maxAttempts && !stable) {
    attempts += 1
    const startRevision = getRevision()
    const currentFiles = [...getFiles()]
    try {
      result = await dedupe(currentFiles, incoming)
    } catch (err) {
      // List changed during a failed attempt: retry from the latest list.
      // Otherwise surface the hashing error.
      if (getRevision() !== startRevision) continue
      throw err
    }
    stable = getRevision() === startRevision
  }

  if (!stable) {
    throw new Error('Could not add the selected PDFs because the file list kept changing. Please try again.')
  }

  return result
}

/** "Skipped N file(s) already added", or '' when nothing was skipped. */
export function skippedNotice(skipped) {
  if (skipped < 1) return ''
  return `Skipped ${skipped} file${skipped > 1 ? 's' : ''} already added`
}
