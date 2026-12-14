import { useSyncExternalStore } from 'react'
import type { MaiaRequest, MaiaResponse } from './maia.worker'
import type { MaiaPrediction } from './maia'

export type MaiaStatus =
  | { state: 'idle' }
  | { state: 'loading'; loaded: number; total: number }
  | { state: 'ready'; fromCache: boolean }
  | { state: 'error'; message: string }

/** One lazily-started Maia worker for the app; the 45 MB model downloads on first use only. */
class MaiaClient {
  status: MaiaStatus = { state: 'idle' }
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private pending = new Map<number, { resolve: (p: MaiaPrediction) => void; reject: (e: Error) => void }>()
  private nextId = 1
  private listeners = new Set<() => void>()

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
  private set(s: MaiaStatus) {
    this.status = s
    this.listeners.forEach((l) => l())
  }

  load(): Promise<void> {
    if (this.ready) return this.ready
    this.worker = new Worker(new URL('./maia.worker.ts', import.meta.url), { type: 'module' })
    this.set({ state: 'loading', loaded: 0, total: 0 })
    this.ready = new Promise((resolve, reject) => {
      this.worker!.onmessage = (e: MessageEvent<MaiaResponse>) => {
        const m = e.data
        if (m.type === 'progress') this.set({ state: 'loading', loaded: m.loaded, total: m.total })
        else if (m.type === 'ready') {
          this.set({ state: 'ready', fromCache: m.fromCache })
          resolve()
        } else if (m.type === 'result') {
          this.pending.get(m.id)?.resolve({ policy: m.policy, value: m.value })
          this.pending.delete(m.id)
        } else if (m.type === 'error') {
          if (m.id !== undefined) {
            this.pending.get(m.id)?.reject(new Error(m.message))
            this.pending.delete(m.id)
          } else {
            this.set({ state: 'error', message: m.message })
            this.worker?.terminate()
            this.worker = null
            this.ready = null
            reject(new Error(m.message))
          }
        }
      }
    })
    const base = import.meta.env.BASE_URL
    const abs = (p: string) => new URL(`${base}${p}`, location.href).href
    this.worker.postMessage({ type: 'init', modelUrl: abs('models/maia3.onnx'), wasmBase: abs('ort/') } satisfies MaiaRequest)
    return this.ready
  }

  async predict(fen: string, eloSelf: number, eloOppo = eloSelf): Promise<MaiaPrediction> {
    await this.load()
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.worker!.postMessage({ type: 'predict', id, fen, eloSelf, eloOppo } satisfies MaiaRequest)
    })
  }
}

export const maia = new MaiaClient()
export const useMaiaStatus = () => useSyncExternalStore(maia.subscribe, () => maia.status)
