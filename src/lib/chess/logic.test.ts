import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import {
  START_FEN,
  availableCaptures,
  checkFen,
  checkedKingSquare,
  describeStatus,
  fenAtPly,
  gameStatus,
  hangingPieces,
  isPromotionMove,
  legalDests,
  newRecord,
  parseUci,
  playUciLine,
  recordFromPgn,
  recordToPgn,
  toUci,
} from './logic'

describe('legalDests', () => {
  it('lists 20 opening moves across 10 pieces', () => {
    const dests = legalDests(new Chess())
    expect(dests.size).toBe(10)
    expect([...dests.values()].flat()).toHaveLength(20)
    expect(dests.get('g1')?.sort()).toEqual(['f3', 'h3'])
  })
  it('dedupes promotion destinations', () => {
    const chess = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1')
    expect(legalDests(chess).get('a7')).toEqual(['a8'])
    expect(isPromotionMove(chess, 'a7', 'a8')).toBe(true)
    expect(isPromotionMove(chess, 'h1', 'h2')).toBe(false)
  })
})

describe('UCI helpers', () => {
  it('round-trips', () => {
    expect(parseUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' })
    expect(parseUci('e2e4')).toEqual({ from: 'e2', to: 'e4', promotion: undefined })
    expect(parseUci('z9e4')).toBeNull()
    expect(toUci({ from: 'e7', to: 'e8', promotion: 'q' })).toBe('e7e8q')
  })
  it('plays a line and rejects illegal moves', () => {
    const moves = playUciLine(START_FEN, ['e2e4', 'e7e5', 'g1f3'])
    expect(moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3'])
    expect(() => playUciLine(START_FEN, ['e2e5'])).toThrow(/Illegal/)
  })
})

describe('FEN / PGN', () => {
  it('validates FEN', () => {
    expect(checkFen(START_FEN).ok).toBe(true)
    expect(checkFen('not a fen').ok).toBe(false)
  })

  it('loads a PGN with headers and replays positions', () => {
    const rec = recordFromPgn(`[Event "Test"]
[White "A"]
[Black "B"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`)
    expect(rec.headers.Event).toBe('Test')
    expect(rec.moves).toHaveLength(7)
    expect(fenAtPly(rec, 0)).toBe(START_FEN)
    const final = new Chess(fenAtPly(rec, 7))
    expect(gameStatus(final)).toEqual({ kind: 'checkmate', winner: 'white' })
    expect(describeStatus(gameStatus(final))).toMatch(/White wins/)
    expect(recordToPgn(rec)).toContain('4. Qxf7#')
    expect(recordToPgn(rec, 2)).not.toContain('Bc4')
  })

  it('loads a PGN that starts from a custom FEN', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
    const rec = recordFromPgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. e4 Kd7 *`)
    expect(rec.startFen).toBe(fen)
    expect(rec.moves.map((m) => m.san)).toEqual(['e4', 'Kd7'])
    expect(recordToPgn(rec)).toContain(fen)
  })

  it('throws on garbage PGN', () => {
    expect(() => recordFromPgn('1. e4 e5 2. Qxf9')).toThrow('Could not parse PGN: unexpected "9"')
    expect(() => recordFromPgn('1. e4 e4')).toThrow(/Could not parse PGN/)
  })

  it('newRecord normalizes and accepts custom FEN', () => {
    expect(newRecord().startFen).toBe(START_FEN)
  })
})

describe('board-state analysis', () => {
  it('finds hanging pieces', () => {
    // Black knight on e5 attacked by Nf3, undefended.
    const chess = new Chess('4k3/8/8/4n3/8/5N2/8/4K3 b - - 0 1')
    const hanging = hangingPieces(chess)
    expect(hanging.map((h) => h.square).sort()).toEqual(['e5', 'f3'])
    expect(hangingPieces(chess, 'b')[0]).toMatchObject({ square: 'e5', type: 'n', attackers: ['f3'] })
  })
  it('defended pieces are not hanging', () => {
    const chess = new Chess('4k3/3p4/8/4n3/8/5N2/8/4K3 b - - 0 1') // d7 pawn doesn't defend e5…
    expect(hangingPieces(chess, 'b').map((h) => h.square)).toContain('e5')
    const defended = new Chess('4k3/8/3p4/4n3/8/5N2/8/4K3 b - - 0 1') // …but d6 does
    expect(hangingPieces(defended, 'b')).toEqual([])
  })
  it('lists captures and the checked king', () => {
    const chess = new Chess('rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3')
    expect(availableCaptures(chess).map((m) => m.san).sort()).toEqual(['Nxe5', 'exd5'])
    expect(checkedKingSquare(chess)).toBeUndefined()
    const mated = new Chess('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')
    expect(checkedKingSquare(mated)).toBe('e1')
  })
})

import { SAMPLE_GAMES, SAMPLE_POSITIONS } from './samples'
describe('bundled samples', () => {
  it('all sample games parse', () => {
    for (const g of SAMPLE_GAMES) expect(recordFromPgn(g.pgn).moves.length).toBeGreaterThan(0)
    expect(recordFromPgn(SAMPLE_GAMES[0].pgn).moves).toHaveLength(33)
  })
  it('all sample FENs are valid', () => {
    for (const p of SAMPLE_POSITIONS) expect(checkFen(p.fen), p.name).toEqual({ ok: true })
  })
})
