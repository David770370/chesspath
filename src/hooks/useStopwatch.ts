import { useEffect, useRef, useState } from 'react'

/** Elapsed ms while `running`; `reset()` zeroes it. Pauses when the tab is hidden. */
export function useStopwatch(running: boolean) {
  const [elapsed, setElapsed] = useState(0)
  const base = useRef(0)
  const startedAt = useRef<number | null>(null)

  useEffect(() => {
    const active = () => running && document.visibilityState === 'visible'
    const sync = () => {
      if (active() && startedAt.current == null) startedAt.current = performance.now()
      if (!active() && startedAt.current != null) {
        base.current += performance.now() - startedAt.current
        startedAt.current = null
      }
      setElapsed(base.current + (startedAt.current != null ? performance.now() - startedAt.current : 0))
    }
    sync()
    const id = window.setInterval(sync, 200)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', sync)
      if (startedAt.current != null) {
        base.current += performance.now() - startedAt.current
        startedAt.current = null
      }
    }
  }, [running])

  const reset = () => {
    base.current = 0
    startedAt.current = running ? performance.now() : null
    setElapsed(0)
  }
  const read = () => base.current + (startedAt.current != null ? performance.now() - startedAt.current : 0)
  return { elapsed, reset, read }
}
