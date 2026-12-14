import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { aggregateAccuracy, formatEval, moveAccuracy, scoreToCp, winPercent } from './evaluation'
import { classifyMove } from './classify'
import { phaseOf } from './phase'
import { identifyOpening, type OpeningBook } from './openings'
import book from '../../data/openings.json'

const c = (cp: number) => ({ cp })
const m = (mate: number) => ({ mate })
const cls = (best: object, played: object, extra: Partial<Parameters<typeof classifyMove>[0]> = {}) =>
  classifyMove({ inBook: false, played: 'a2a3', bestMove: 'e2e4', bestScore: best as never, playedScore: played as never, ...extra }).classification

describe('evaluation maths', () => {
  it('win% is 50 at equality and symmetric', () => {
    expect(winPercent(0)).toBe(50)
    expect(winPercent(300) + winPercent(-300)).toBeCloseTo(100)
    expect(winPercent(5000)).toBe(winPercent(1000))
  })
  it('accuracy is ~100 for no loss and falls with win% drop', () => {
    expect(moveAccuracy(60, 60)).toBe(100)
    expect(moveAccuracy(60, 40)).toBeLessThan(45)
    expect(aggregateAccuracy([])).toBeNull()
    expect(aggregateAccuracy([100, 100])).toBe(100)
    expect(aggregateAccuracy([100, 10])!).toBeLessThan(50)
  })
  it('mate scores', () => {
    expect(scoreToCp(m(3))).toBe(9970)
    expect(scoreToCp(m(0))).toBe(-10000)
    expect(formatEval(m(-2))).toBe('#-2')
    expect(formatEval(c(137))).toBe('+1.4')
  })
})

describe('classifyMove', () => {
  it('book and best', () => {
    expect(cls(c(30), c(-200), { inBook: true })).toBe('book')
    expect(cls(c(30), c(30), { played: 'e2e4' })).toBe('best')
  })
  it('centipawn-loss bands', () => {
    expect(cls(c(50), c(45))).toBe('best')
    expect(cls(c(50), c(30))).toBe('excellent')
    expect(cls(c(50), c(0))).toBe('good')
    expect(cls(c(50), c(-50))).toBe('inaccuracy')
    expect(cls(c(50), c(-120))).toBe('mistake')
    expect(cls(c(50), c(-300))).toBe('blunder')
  })
  it('missed wins and forced mates', () => {
    expect(cls(c(350), c(20))).toBe('miss')
    expect(cls(m(2), c(40))).toBe('miss')
    expect(cls(m(2), c(-400))).toBe('blunder')
    expect(cls(m(2), m(3))).toBe('excellent') // slightly slower mate
    expect(cls(m(2), m(6))).toBe('good')
    expect(cls(c(20), m(-3))).toBe('blunder')
  })
  it('does not over-punish when the result is unchanged', () => {
    expect(cls(c(1000), c(600))).toBe('good') // still crushing
    expect(cls(c(-800), c(-1000))).toBe('good') // already lost
    expect(cls(m(-2), m(-1))).toBe('good')
  })
})

describe('phases', () => {
  it('opening → middlegame → endgame', () => {
    expect(phaseOf(new Chess().fen(), 0, true)).toBe('opening')
    expect(phaseOf('r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/2NBPN2/PP3PPP/R2QK2R w KQ - 0 12', 40, false)).toBe('middlegame')
    expect(phaseOf('8/5pk1/6p1/8/3R4/6P1/5PK1/3r4 w - - 0 40', 80, false)).toBe('endgame')
  })
})

describe('opening identification', () => {
  const ob = book as unknown as OpeningBook
  it('names the Italian Game and finds where theory ends', () => {
    const g = new Chess()
    g.loadPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. h4 h5')
    const info = identifyOpening(new Chess().fen(), g.history({ verbose: true }), ob)!
    expect(info.eco).toMatch(/^C5/)
    expect(info.name).toMatch(/Italian/)
    expect(info.leftBookAt).not.toBeNull()
    expect(info.bookPlies).toBeGreaterThanOrEqual(6)
  })
  it('recognises transpositions and ignores custom starts', () => {
    const g = new Chess()
    g.loadPgn('1. Nf3 d5 2. d4') // transposes to a 1.d4 d5 line
    expect(identifyOpening(new Chess().fen(), g.history({ verbose: true }), ob)).not.toBeNull()
    expect(identifyOpening('8/8/8/4k3/8/8/8/4K2Q w - - 0 1', [], ob)).toBeNull()
  })
})
