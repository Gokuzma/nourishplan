import { describe, it, expect } from 'vitest'
import { RETRY_SAVE } from './retrySave'

describe('trying a save again', () => {
  it('tries twice more after a timeout or a lost connection', () => {
    const timeout = { code: '57014', message: 'canceling statement due to statement timeout' }
    expect(RETRY_SAVE.retry(0, timeout)).toBe(true)
    expect(RETRY_SAVE.retry(1, new TypeError('Load failed'))).toBe(true)
    expect(RETRY_SAVE.retry(2, timeout)).toBe(false)
  })
  it('does not repeat a save that was refused', () => {
    expect(RETRY_SAVE.retry(0, { code: '42501', message: 'new row violates row-level security policy' })).toBe(false)
  })
})
