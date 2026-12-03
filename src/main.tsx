import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource-variable/nunito'
import './styles/global.css'
import App from './App.tsx'
import { installGlobalErrorReporting } from './lib/errorReporting'
import { checkForUpdateOnReturn } from './lib/appUpdate'

installGlobalErrorReporting()
checkForUpdateOnReturn()

// Scrolling over a number box must scroll the page, not change the number: a
// number box under the pointer lets go of the keyboard when the wheel turns
document.addEventListener('wheel', event => {
  const target = event.target
  if (target instanceof HTMLInputElement && target.type === 'number' && document.activeElement === target) target.blur()
}, { passive: true })

// Force immediate update when new SW is available — no stale cache
registerSW({
  immediate: true,
  onNeedRefresh() {
    // New content available — reload immediately
    window.location.reload()
  },
  onOfflineReady() {
    // Offline ready — no action needed
  },
})

// The dark theme in the making: on the local test copy only, a corner button turns it on
// for that browser. The published app never runs this (it stays light until the theme is ready)
if (import.meta.env.DEV) {
  const KEY = 'dark-test'
  const apply = () => document.documentElement.classList.toggle('dark', localStorage.getItem(KEY) === 'on')
  apply()
  const button = document.createElement('button')
  button.type = 'button'
  button.style.cssText = 'position:fixed;top:6px;right:6px;z-index:9999;font:600 11px system-ui;padding:4px 8px;border:1px solid #888;background:#fff;color:#111;opacity:0.85'
  const label = () => { button.textContent = localStorage.getItem(KEY) === 'on' ? 'Light' : 'Dark' }
  label()
  button.addEventListener('click', () => {
    localStorage.setItem(KEY, localStorage.getItem(KEY) === 'on' ? 'off' : 'on')
    apply()
    label()
  })
  document.body.appendChild(button)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
