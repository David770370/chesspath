import { describe, expect, it } from 'vitest'
import { decode, encode, indexMove, mirrorMove, moveIndex, sampleMove } from './maia'

describe('maia encoding', () => {
  it('vocabulary round-trips and matches the published layout', () => {
    expect(moveIndex('a1b1')).toBe(1)
    expect(moveIndex('a7a8q')).toBe(4096)
    expect(moveIndex('a7b8b')).toBe(4102)
    expect(moveIndex('h7h8n')).toBe(4351)
    for (let i = 0; i < 4352; i++) expect(moveIndex(indexMove(i))).toBe(i)
  })
  it('one-hot tokens from White’s side; Black positions are mirrored', () => {
    const w = encode('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')
    expect(w.black).toBe(true)
    expect(w.tokens.reduce((a, b) => a + b, 0)).toBe(32)
    // Black's e7 pawn appears as a *white* pawn on e2 (square 12, channel 0)
    expect(w.tokens[12 * 12 + 0]).toBe(1)
    // White's e4 pawn appears as a black pawn on e5 (square 36, channel 6)
    expect(w.tokens[36 * 12 + 6]).toBe(1)
    const e5 = w.legal.find((l) => l.uci === 'e7e5')!
    expect(e5.index).toBe(moveIndex('e2e4'))
    expect(mirrorMove('e7e5')).toBe('e2e4')
    expect(w.legal).toHaveLength(20)
  })
  it('decodes to a legal-only distribution and samples sensibly', () => {
    const inp = encode('8/8/8/8/8/8/k7/7K w - - 0 1')
    const logits = new Float32Array(4352)
    logits[moveIndex('h1g1')] = 5
    const pred = decode(inp, logits, [0, 0, 10])
    expect(pred.policy[0].uci).toBe('h1g1')
    expect(pred.policy.reduce((a, b) => a + b.p, 0)).toBeCloseTo(1)
    expect(pred.value).toBeGreaterThan(0.99)
    expect(sampleMove(pred.policy, () => 0)).toBe('h1g1')
  })
})
