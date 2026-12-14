import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { acceptsDraw, botGamePgn, botTurn, chessOf, ruleEnding, userScore, type BotGameState } from './game'
import { BOTS } from './bots'
import { recordFromPgn } from '../lib/chess/logic'

const state = (moves: string[], extra: Partial<BotGameState> = {}): BotGameState => ({ botId: 'maia-700', userColor: 'w', moves, startedAt: Date.UTC(2026, 11, 14), hopeless: 0, ...extra })
const pred = (value: number) => ({ value, policy: [{ uci: 'e7e5', p: 0.7 }, { uci: 'c7c5', p: 0.29 }, { uci: 'a7a5', p: 0.01 }] })

describe('bot game rules', () => {
  it('samples human moves, ignoring flukes below 2%', () => {
    const picks = new Set(Array.from({ length: 200 }, (_, i) => (botTurn(pred(0.5), state(['e2e4']), () => (i / 200)) as { uci: string }).uci))
    expect(picks).toEqual(new Set(['e7e5', 'c7c5']))
  })
  it('resigns only after a hopeless streak, never in the opening', () => {
    const long = Array(40).fill('x')
    expect(botTurn(pred(0.01), state(long, { hopeless: 1 }))).toMatchObject({ kind: 'move', hopeless: 2 })
    expect(botTurn(pred(0.01), state(long, { hopeless: 2 }))).toEqual({ kind: 'resign' })
    expect(botTurn(pred(0.01), state(['e2e4'], { hopeless: 5 })).kind).toBe('move')
    expect(botTurn(pred(0.3), state(long, { hopeless: 2 }))).toMatchObject({ kind: 'move', hopeless: 0 })
  })
  it('accepts draws only when not better and after move 20', () => {
    expect(acceptsDraw(pred(0.5), 40)).toBe(true)
    expect(acceptsDraw(pred(0.8), 60)).toBe(false)
    expect(acceptsDraw(pred(0.3), 10)).toBe(false)
  })
  it('detects rule endings and writes a PGN that Game Review can import', () => {
    const s = state(['f2f3', 'e7e5', 'g2g4', 'd8h4'], { userColor: 'w' })
    const end = ruleEnding(chessOf(s))
    expect(end).toEqual({ result: '0-1', reason: 'Checkmate' })
    expect(userScore(end!, 'w')).toBe(0)
    const pgn = botGamePgn({ ...s, ending: end }, BOTS[0])
    expect(pgn).toContain('[Black "Pip (Maia 700)"]')
    expect(pgn).toContain('[Result "0-1"]')
    expect(pgn).toMatch(/Qh4#/)
    const rec = recordFromPgn(pgn)
    expect(rec.moves).toHaveLength(4)
    expect(rec.headers.White).toBe('You')
    expect(ruleEnding(new Chess('8/8/8/8/8/8/k7/7K w - - 0 1'))?.reason).toBe('Insufficient material')
  })
})
