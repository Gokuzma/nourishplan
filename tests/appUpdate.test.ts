import { describe, it, expect, vi } from 'vitest'
import { checkForUpdateOnReturn } from '../src/lib/appUpdate'

describe('checkForUpdateOnReturn', () => {
  it('looks for a new version when the app comes back, but not in the middle of a stock check', async () => {
    const getRegistration = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration } })
    checkForUpdateOnReturn()
    window.history.pushState({}, '', '/inventory/check?where=fridge')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(getRegistration).not.toHaveBeenCalled()
    window.history.pushState({}, '', '/plan')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(getRegistration).toHaveBeenCalledTimes(1)
  })
})
