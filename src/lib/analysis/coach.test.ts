import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { explainMove, lineSan } from './coach'
import type { Classification } from './classify'

function note(fen: string, playedSan: string, refutation: string[], opts: { cls?: Classification; best?: string; bestPv?: string[]; bestScore?: object; playedScore?: object } = {}) {
  const c = new Chess(fen)
  const played = c.move(playedSan)
  return explainMove({
    fenBefore: fen,
    played,
    classification: opts.cls ?? 'blunder',
    bestMove: opts.best ?? null,
    bestPv: opts.bestPv ?? (opts.best ? [opts.best] : []),
    bestScore: (opts.bestScore ?? { cp: 0 }) as never,
    playedScore: (opts.playedScore ?? { cp: -400 }) as never,
    refutation,
  })
}

describe('Concept Analyzer', () => {
  it('hanging piece (the piece just moved)', () => {
    const n = note('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'Qh4', ['f3h4'])
    expect(n.motif).toBe('hanging')
    expect(n.text).toBe('Your queen on h4 can simply be taken: Nxh4.')
    expect(n.shapes[0]).toEqual({ orig: 'f3', dest: 'h4', brush: 'red' })
  })
  it('hanging piece (left behind undefended)', () => {
    // Black's knight on c6 defends the e5 knight; moving it away leaves e5 loose.
    const n = note('r1bqkb1r/pppp1ppp/2n5/4n3/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 0 1', 'Nb4', ['f3e5'])
    expect(n.text).toMatch(/leaves your knight on e5 undefended/)
  })
  it('knight fork', () => {
    const n = note('r3k3/1p4p1/8/1N6/8/8/1P4P1/4K3 b - - 0 1', 'g6', ['b5c7', 'e8d7', 'c7a8'])
    expect(n.motif).toBe('fork')
    expect(n.text).toBe('This allows Nc7+, which forks your king and rook.')
  })
  it('pin', () => {
    const n = note('4k3/7p/2n5/8/8/8/8/3BK3 b - - 0 1', 'h6', ['d1a4'])
    expect(n.motif).toBe('pin')
    expect(n.text).toMatch(/pinning your knight to your king/)
  })
  it('skewer', () => {
    // …Kd5?? walks onto the d-file in front of the queen: Rd1+ skewers king and queen.
    const n = note('3q4/8/8/4k3/8/8/8/R5K1 b - - 0 1', 'Kd5', ['a1d1', 'd5e6', 'd1d8'])
    expect(n.motif).toBe('skewer')
    expect(n.text).toBe('This allows Rd1+, a skewer: your king must move and the queen behind it falls.')
  })
  it('discovered attack', () => {
    // White bishop b3 is masked by Nd5; moving the knight uncovers the attack on Black's rook f7.
    const n = note('6k1/5r2/8/3N4/8/1B6/8/6K1 b - - 0 1', 'Kh8', ['d5e3'])
    expect(n.motif).toBe('discovered')
    expect(n.text).toMatch(/discovered attack: the bishop on b3 suddenly hits your rook/)
  })
  it('allowing mate, with a shelter pawn move → king safety', () => {
    const n = note('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g4', ['d8h4'], { playedScore: { mate: -1 } })
    expect(n.motif).toBe('king-safety')
    expect(n.text).toBe('This weakens your king’s shelter and allows a mating attack: 2… Qh4#.')
  })
  it('missed opportunities never reveal the move until solution time', () => {
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
    const n = note(fen, 'Nc3', ['h4e4'], { cls: 'miss', best: 'f3h4', bestPv: ['f3h4', 'g8f6'], bestScore: { cp: 800 }, playedScore: { cp: 50 } })
    expect(n.motif).toBe('missed-win')
    expect(n.text).not.toMatch(/Nxh4/)
    expect(n.solutionText).toBe('You missed a chance to win material with **Nxh4**.')
    expect(n.shapes[0]).toEqual({ orig: 'f3', dest: 'h4', brush: 'green' })
    const mate = note('7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', 'Qb2', [], { cls: 'miss', best: 'b1b8', bestScore: { mate: 1 }, playedScore: { cp: 900 } })
    expect(mate.motif).toBe('missed-mate')
    expect(mate.solutionText).toMatch(/Qb8#/)
  })
  it('formats lines with move numbers', () => {
    expect(lineSan('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', ['e7e5', 'g1f3', 'b8c6'])).toBe('1… e5 2. Nf3 Nc6')
  })
})
