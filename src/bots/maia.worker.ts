/// <reference lib="webworker" />
/**
 * Maia bot worker: loads the Maia-3 ONNX network with onnxruntime-web (CPU/WASM, single thread so
 * no cross-origin isolation is needed) and answers move-prediction requests.
 */
import * as ort from 'onnxruntime-web/wasm'
import { decode, encode } from './maia'

export type MaiaRequest =
  | { type: 'init'; modelUrl: string; wasmBase: string }
  | { type: 'predict'; id: number; fen: string; eloSelf: number; eloOppo: number }
export type MaiaResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; fromCache: boolean }
  | { type: 'error'; message: string; id?: number }
  | { type: 'result'; id: number; policy: { uci: string; p: number }[]; value: number }

const CACHE = 'chesspath-models-v1'
let session: Promise<ort.InferenceSession> | null = null
const post = (m: MaiaResponse) => self.postMessage(m)

/**
 * Fetch the model once, reporting progress, and keep it in Cache Storage for later visits.
 * Inside the iOS app (capacitor:// scheme) the model is bundled with the app, so there is nothing
 * to cache, and streaming may be unavailable: both fall back gracefully.
 */
async function loadModel(url: string): Promise<{ bytes: Uint8Array; fromCache: boolean }> {
  const web = /^https?:/.test(url)
  const cache = web && 'caches' in self ? await caches.open(CACHE).catch(() => null) : null
  const hit = await cache?.match(url).catch(() => undefined)
  if (hit) return { bytes: new Uint8Array(await hit.arrayBuffer()), fromCache: true }
  const res = await fetch(url)
  if (!res.ok && res.status !== 0) throw new Error(`Could not download the Maia model (HTTP ${res.status})`)
  if (!res.body) return { bytes: new Uint8Array(await res.arrayBuffer()), fromCache: !web }
  const total = Number(res.headers.get('content-length')) || 45_683_801
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  let lastPost = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.length
    if (loaded - lastPost > 512 * 1024) {
      lastPost = loaded
      post({ type: 'progress', loaded, total })
    }
  }
  const bytes = new Uint8Array(loaded)
  let off = 0
  for (const c of chunks) {
    bytes.set(c, off)
    off += c.length
  }
  if (cache) await cache.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => undefined)
  return { bytes, fromCache: !web }
}

self.onmessage = async (e: MessageEvent<MaiaRequest>) => {
  const msg = e.data
  if (msg.type === 'init') {
    if (session) return
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmPaths = msg.wasmBase
    session = (async () => {
      const { bytes, fromCache } = await loadModel(msg.modelUrl)
      const s = await ort.InferenceSession.create(bytes, { graphOptimizationLevel: 'basic' })
      post({ type: 'ready', fromCache })
      return s
    })()
    session.catch((err: Error) => {
      session = null
      post({ type: 'error', message: err.message })
    })
    return
  }
  if (msg.type === 'predict') {
    try {
      if (!session) throw new Error('Maia is not loaded')
      const s = await session
      const inp = encode(msg.fen)
      if (!inp.legal.length) throw new Error('No legal moves')
      const r = await s.run({
        tokens: new ort.Tensor('float32', inp.tokens, [1, 64, 12]),
        elo_self: new ort.Tensor('float32', Float32Array.from([msg.eloSelf]), [1]),
        elo_oppo: new ort.Tensor('float32', Float32Array.from([msg.eloOppo]), [1]),
      })
      const pred = decode(inp, r.logits_move.data as Float32Array, r.logits_value.data as Float32Array)
      post({ type: 'result', id: msg.id, policy: pred.policy.slice(0, 12), value: pred.value })
    } catch (err) {
      post({ type: 'error', id: msg.id, message: (err as Error).message })
    }
  }
}
