import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import type { Query } from '@tanstack/react-query'
import { del, get, set } from 'idb-keyval'

/**
 * What the app loaded last time, kept on this device (IndexedDB) so a page
 * shows it the moment it opens and refreshes it from the server behind. The
 * server can take several seconds to answer when the app opens after a quiet
 * spell; without this every page waited for it. Signing out clears the cache
 * and with it this copy.
 */

/** How long a kept copy stays usable; queries must live in memory at least as long. */
export const PERSIST_MAX_AGE_MS = 1000 * 60 * 60 * 48

/**
 * Raise this when a query's data changes shape (a field renamed or removed,
 * an array that becomes an object), so a copy in the old shape is thrown away
 * instead of shown. Not tied to the build: a new deploy keeps the copy, and the
 * page refreshes it from the server as it opens.
 */
export const PERSIST_BUSTER = 'v1'

export const queryPersister = createAsyncStoragePersister({
  storage: {
    getItem: key => get<string>(key).then(value => value ?? null),
    setItem: (key, value: string) => set(key, value),
    removeItem: key => del(key),
  },
  key: 'nourishplan-query-cache',
  throttleTime: 2000,
})

const jsonSafeByData = new WeakMap<object, boolean>()

/**
 * True when the value comes back the same after JSON: plain objects, arrays,
 * strings, numbers, booleans and null. A Map, a Set or a Date would come back
 * as something else and break the page that reads it, so those are not kept.
 */
export function isJsonSafe(value: unknown): boolean {
  if (value === null) return true
  const kind = typeof value
  if (kind === 'string' || kind === 'boolean') return true
  if (kind === 'number') return Number.isFinite(value)
  if (kind !== 'object') return false
  const object = value as object
  const known = jsonSafeByData.get(object)
  if (known !== undefined) return known
  let safe: boolean
  if (Array.isArray(object)) {
    safe = object.every(isJsonSafe)
  } else {
    const prototype = Object.getPrototypeOf(object)
    safe = (prototype === Object.prototype || prototype === null) && Object.values(object).every(isJsonSafe)
  }
  jsonSafeByData.set(object, safe)
  return safe
}

/** Keep only finished, successful loads whose data survives being saved. */
export function shouldPersistQuery(query: Query): boolean {
  return query.state.status === 'success' && query.state.data !== undefined && isJsonSafe(query.state.data)
}
