export type ThemePreference = 'light' | 'dark' | 'system'

// The choice made in The Fine Print. A new key: values left under the old
// 'theme' key were written while the control did nothing, so they are not choices.
export const THEME_KEY = 'theme-choice'

/** The stored choice; light until someone chooses otherwise. */
export function storedTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_KEY)
    return stored === 'dark' || stored === 'system' ? stored : 'light'
  } catch {
    return 'light'
  }
}

/** Puts a choice on the page: dark, or the device's own setting for "system". */
export function applyTheme(preference: ThemePreference) {
  const dark = preference === 'dark'
    || (preference === 'system' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function toggleTheme(preference: ThemePreference) {
  try {
    localStorage.setItem(THEME_KEY, preference)
  } catch {
    // Not kept (private window): it lasts until the page is reloaded
  }
  applyTheme(preference)
}
