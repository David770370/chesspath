// Copies the single-threaded "lite" Stockfish 19 WASM build into public/engine so it can be
// loaded as a classic Web Worker (no SharedArrayBuffer / COOP-COEP headers needed).
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const bin = join(dirname(require.resolve('stockfish/package.json')), 'bin')
const out = new URL('../public/engine/', import.meta.url)
mkdirSync(out, { recursive: true })
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) copyFileSync(join(bin, f), new URL(f, out))
console.log('stockfish engine copied to public/engine')

// ONNX Runtime's plain (CPU, SIMD) WebAssembly binary for the Maia bot worker.
const ortDist = join(dirname(require.resolve('onnxruntime-web')), '..', 'dist')
const ortOut = new URL('../public/ort/', import.meta.url)
mkdirSync(ortOut, { recursive: true })
for (const f of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) copyFileSync(join(ortDist, f), new URL(f, ortOut))
console.log('onnxruntime wasm copied to public/ort')
