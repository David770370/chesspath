import { describe, expect, it } from 'vitest'
import { judgeMove } from './judge'

describe('judgeMove', () => {
  const kq = '7k/5K2/8/6Q1/8/8/8/8 w - - 0 1'
  it('accepts the expected move and rejects others', () => {
    expect(judgeMove(kq, ['g5g7'], 0, 'g5g7')).toBe('correct')
    expect(judgeMove(kq, ['g5g7'], 0, 'g5g6')).toBe('wrong') // stalemate is not mate
    expect(judgeMove(kq, ['g5g7'], 0, 'g5a1')).toBe('illegal')
  })
  it('accepts any checkmate on the last move', () => {
    expect(judgeMove(kq, ['g5g7'], 0, 'g5h6')).toBe('correct')
    expect(judgeMove(kq, ['g5g7'], 0, 'g5h4')).toBe('correct')
  })
  it('honours alsoAccept on the first move only', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    expect(judgeMove(start, ['e2e4'], 0, 'd2d4', ['d2d4'])).toBe('correct')
    expect(judgeMove(start, ['e2e4'], 0, 'c2c4', ['d2d4'])).toBe('wrong')
  })
  it('distinguishes promotion pieces', () => {
    const fen = '8/P6k/8/8/8/8/8/K7 w - - 0 1'
    expect(judgeMove(fen, ['a7a8n', 'h7g6', 'a1b2'], 0, 'a7a8n')).toBe('correct')
    expect(judgeMove(fen, ['a7a8n', 'h7g6', 'a1b2'], 0, 'a7a8q')).toBe('wrong')
  })
})
