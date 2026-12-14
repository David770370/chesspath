import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { db } from './db/db'

// Dev-only handle for debugging and end-to-end tests.
if (import.meta.env.DEV) (window as unknown as { __chesspath: unknown }).__chesspath = { db }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
