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
