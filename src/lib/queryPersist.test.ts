import { describe, expect, it } from 'vitest'
import { isJsonSafe } from './queryPersist'

describe('isJsonSafe', () => {
  it('keeps plain data', () => {
    expect(isJsonSafe([{ id: 'a', n: 2, ok: true, nested: { list: ['x', null] } }])).toBe(true)
    expect(isJsonSafe(null)).toBe(true)
  })

  it('refuses values that would change after saving', () => {
    expect(isJsonSafe(new Map())).toBe(false)
    expect(isJsonSafe({ when: new Date() })).toBe(false)
    expect(isJsonSafe([new Set([1])])).toBe(false)
    expect(isJsonSafe({ n: Number.NaN })).toBe(false)
    expect(isJsonSafe({ missing: undefined })).toBe(false)
  })
})
