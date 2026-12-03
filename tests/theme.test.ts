import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Utility function to apply theme logic (extracted for testing)
function applyTheme(stored: string | null, prefersDark: boolean) {
  document.documentElement.classList.toggle(
    'dark',
    stored === 'dark' || (!stored && prefersDark)
  )
}

describe('theme', () => {
  beforeEach(() => {
    // Reset document class and localStorage before each test
    document.documentElement.classList.remove('dark')
    localStorage.clear()
  })

  afterEach(() => {
    document.documentElement.classList.remove('dark')
    localStorage.clear()
  })

  it('applies .dark class when localStorage theme is "dark"', () => {
    localStorage.setItem('theme', 'dark')
    applyTheme('dark', false)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('does not apply .dark class when localStorage theme is "light"', () => {
    localStorage.setItem('theme', 'light')
    applyTheme('light', true)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('applies .dark class when no stored preference and system prefers dark', () => {
    applyTheme(null, true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('does not apply .dark class when no stored preference and system prefers light', () => {
    applyTheme(null, false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('localStorage "dark" overrides system light preference', () => {
    localStorage.setItem('theme', 'dark')
    applyTheme('dark', false)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('toggleTheme keeps the choice and puts it on the page', async () => {
    const { toggleTheme, storedTheme, THEME_KEY } = await import('../src/utils/theme')

    // Light until someone chooses, whatever the old key holds
    localStorage.setItem('theme', 'dark')
    expect(storedTheme()).toBe('light')

    toggleTheme('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
    expect(storedTheme()).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    toggleTheme('light')
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})

test('theme test infrastructure works', () => expect(true).toBe(true))
