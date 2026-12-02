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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
