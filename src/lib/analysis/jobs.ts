import { useSyncExternalStore } from 'react'
import { analyzeStoredGame } from '../../db/games'
import { getEngine } from '../../engine/engine'

/**
 * Background analysis jobs, kept outside React so a review keeps running when the user
 * navigates away (and isn't started twice by StrictMode or a remount).
 */
export interface JobState { done: number; total: number; error?: string; running: boolean }

const jobs = new Map<string, JobState>()
const controllers = new Map<string, AbortController>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const set = (id: string, s: JobState) => {
  jobs.set(id, s)
  emit()
}

export function startAnalysis(id: string, depth = 12) {
  if (jobs.get(id)?.running) return
  const ctrl = new AbortController()
  controllers.set(id, ctrl)
  set(id, { done: 0, total: 0, running: true })
  analyzeStoredGame(id, getEngine(), { depth, signal: ctrl.signal, onProgress: (done, total) => set(id, { done, total, running: true }) })
    .then(() => jobs.delete(id))
    .catch((e: Error) => {
      if (e.name === 'AbortError') jobs.delete(id)
      else jobs.set(id, { done: 0, total: 0, running: false, error: e.message })
    })
    .finally(() => {
      controllers.delete(id)
      emit()
    })
}

export const cancelAnalysis = (id: string) => controllers.get(id)?.abort()

export function useAnalysisJob(id: string): JobState | undefined {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => jobs.get(id),
  )
}
