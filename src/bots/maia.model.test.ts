/// <reference types="node" />
import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web'
import { decode, encode, type MaiaPrediction } from './maia'

// The real Maia-3 network (public/models/maia3.onnx) through the same onnxruntime-web build the browser uses.
let session: ort.InferenceSession
async function predict(fen: string, elo: number): Promise<MaiaPrediction> {
  const inp = encode(fen)
  const r = await session.run({
    tokens: new ort.Tensor('float32', inp.tokens, [1, 64, 12]),
    elo_self: new ort.Tensor('float32', Float32Array.from([elo]), [1]),
    elo_oppo: new ort.Tensor('float32', Float32Array.from([elo]), [1]),
  })
  return decode(inp, r.logits_move.data as Float32Array, r.logits_value.data as Float32Array)
}
const p = (pred: MaiaPrediction, uci: string) => pred.policy.find((m) => m.uci === uci)?.p ?? 0

describe('Maia-3 model', () => {
  beforeAll(async () => {
    ort.env.wasm.numThreads = 1
    session = await ort.InferenceSession.create(readFileSync('public/models/maia3.onnx'))
  }, 60_000)

  it('plays normal human openings', async () => {
    const start = await predict('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1300)
    expect(['e2e4', 'd2d4']).toContain(start.policy[0].uci)
    const black = await predict('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 1300)
    expect(['e7e5', 'c7c5', 'd7d5', 'e7e6']).toContain(black.policy[0].uci) // mirrored back to Black's real moves
  })

  it('takes a hanging queen at every level', async () => {
    for (const elo of [700, 1900]) expect((await predict('rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', elo)).policy[0].uci).toBe('f3h4')
  })

  it('weaker settings blunder more (Scholar’s-mate trap: …Nf6??)', async () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
    const low = p(await predict(fen, 700), 'g8f6')
    const high = p(await predict(fen, 1900), 'g8f6')
    expect(low).toBeGreaterThan(high * 2)
  })
})
