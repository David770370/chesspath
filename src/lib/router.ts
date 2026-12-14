import { useSyncExternalStore } from 'react'

/** Tiny hash router: `#/woodpecker` → ['woodpecker']. Works on any static host, no server config. */
const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const read = () => window.location.hash.replace(/^#\/?/, '')

export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, read, () => '')
  return hash.split('/').filter(Boolean)
}

export function navigate(path: string) {
  window.location.hash = path.startsWith('/') ? path : `/${path}`
}
