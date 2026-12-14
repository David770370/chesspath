import { afterAll, describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { DRILLS } from './drills'
import { judge } from './verdict'
import { Engine } from '../../engine/engine'
import { nodeTransport } from '../../engine/nodeTransport'
import { scoreToCp } from '../analysis/evaluation'

const kp = DRILLS.find((d) => d.id === 'kp-key-square')!
const def = DRILLS.find((d) => d.id === 'kp-defend')!

describe('drill data', () => {
  it('positions are legal, user is to move, ids unique', () => {
    expect(new Set(DRILLS.map((d) => d.id)).size).toBe(DRILLS.length)
    for (const d of DRILLS) {
      const c = new Chess(d.fen)
      expect(c.turn(), d.id).toBe(d.user)
      expect(c.isGameOver(), d.id).toBe(false)
      expect(d.goal === 'draw' ? d.surviveMoves : d.successOn, d.id).toBeTruthy()
    }
  })
})

describe('judge (strict condition)', () => {
  it('fails a win drill when the eval drops, succeeds on promotion while winning', () => {
    const c = new Chess(kp.fen)
    expect(judge(kp, c, { userScore: { cp: 600 }, userMoved: true, userMoves: 1 }).kind).toBe('continue')
    expect(judge(kp, c, { userScore: { cp: 0 }, userMoved: true, userMoves: 1 }).kind).toBe('fail')
    expect(judge(kp, c, { userScore: { mate: 5 }, userMoved: true, promoted: true, userMoves: 9 }).kind).toBe('success')
  })
  it('draws are failures in win drills and successes in draw drills', () => {
    const stalemate = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
    expect(judge(kp, stalemate, { userMoved: true, userMoves: 3 })).toMatchObject({ kind: 'fail', text: expect.stringContaining('Stalemate') })
    const bare = new Chess('8/8/3k4/8/3K4/8/8/8 w - - 0 1')
    expect(judge(def, bare, { userMoved: true, userMoves: 3 }).kind).toBe('success')
  })
  it('draw drill: losing eval fails; surviving enough moves succeeds', () => {
    const c = new Chess('8/8/4k3/8/3KP3/8/8/8 w - - 1 1')
    expect(judge(def, c, { userScore: { cp: -900 }, userMoved: true, userMoves: 1 }).kind).toBe('fail')
    expect(judge(def, c, { userScore: { cp: 0 }, userMoved: true, userMoves: 12 }).kind).toBe('success')
  })
})

describe('drills vs Stockfish', () => {
  const engine = new Engine(nodeTransport())
  afterAll(() => engine.terminate())
  it('every win drill is winning and every draw drill is holdable', async () => {
    for (const d of DRILLS) {
      const r = await engine.analyse(d.fen, { depth: 16 })
      const cp = scoreToCp(r.lines[0].score)
      if (d.goal === 'win') expect(cp, d.id).toBeGreaterThanOrEqual(Math.max(150, d.failBelow ?? 150))
      else expect(Math.abs(cp), d.id).toBeLessThan(100)
    }
  }, 120_000)
  it('the key-square drill has a unique winning move (Kd3)', async () => {
    const r = await engine.analyse(kp.fen, { depth: 18, multipv: 3 })
    expect(r.bestmove).toBe('e2d3')
    expect(scoreToCp(r.lines[1].score)).toBeLessThan(100)
  }, 60_000)
})
