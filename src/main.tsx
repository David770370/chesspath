import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { db } from './db/db'
import { getEngine } from './engine/engine'

// Dev-only handle for debugging and end-to-end tests.
if (import.meta.env.DEV) (window as unknown as { __chesspath: unknown }).__chesspath = { db, getEngine }

// Offline support for the website version. Not in the iOS app (capacitor:// has everything bundled)
// and not in development.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
