/// <reference types="node" />
/* Test-only: run the same Stockfish build in a Node child process. */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import type { Transport } from './engine'

export function nodeTransport(): Transport {
  const require = createRequire(import.meta.url)
  const proc = spawn(process.execPath, [require.resolve('stockfish/bin/stockfish-19-lite-single.js')])
  let buf = ''
  let cb: (l: string) => void = () => {}
  proc.stdout.on('data', (d: Buffer) => {
    buf += d.toString()
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      cb(buf.slice(0, i).trim())
      buf = buf.slice(i + 1)
    }
  })
  return { post: (c) => proc.stdin.write(c + '\n'), listen: (f) => (cb = f), terminate: () => proc.kill() }
}
