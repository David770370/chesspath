import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { analyzeStoredGame, importGame } from './games'
import { getOrCreateSession } from './repo'
import { Engine } from '../engine/engine'
import { nodeTransport } from '../engine/nodeTransport'
import { dayKey } from '../lib/dates'
import { keyMoments, evalSeries } from '../lib/analysis/review'

const engine = new Engine(nodeTransport())
afterAll(() => engine.terminate())
beforeEach(async () => {
  await db.delete()
  await db.open()
})

const SCHOLAR = `[White "Coach"]\n[Black "Me"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`

describe('game review pipeline (real Stockfish)', () => {
  it('rejects bad input', async () => {
    await expect(importGame({ pgn: '1. e4 e5 2. Qxf9', userColor: 'w' })).rejects.toThrow(/Could not parse PGN/)
    await expect(importGame({ pgn: '1. e4', userColor: 'w' })).rejects.toThrow(/fewer than two moves/)
  })

  it('classifies, explains, scores accuracy and creates warm-up blunder cards', async () => {
    const today = dayKey()
    await getOrCreateSession(today) // an open session: blunders should join today's warm-up
    const game = await importGame({ pgn: SCHOLAR, userColor: 'b' })
    let progress = 0
    const { analysis, added } = await analyzeStoredGame(game.id, engine, { depth: 8, onProgress: (d) => (progress = d) })
    expect(progress).toBe(8) // 7 moves → 8 positions

    expect(analysis.opening?.eco).toMatch(/^C2/)
    const nf6 = analysis.plies[5]
    expect(nf6.san).toBe('Nf6')
    expect(nf6.classification).toBe('blunder')
    expect(nf6.note.motif).toMatch(/mate-allowed|king-safety/)
    expect(nf6.note.text).toMatch(/checkmate|mating attack/)
    expect(nf6.note.text).toContain('Qxf7#')
    expect(analysis.plies[6].classification).toMatch(/best|book/)
    expect(analysis.accuracy.b.overall!).toBeLessThan(analysis.accuracy.w.overall!)
    expect(keyMoments(analysis, 'b').map((p) => p.san)).toContain('Nf6')
    expect(evalSeries(analysis)).toHaveLength(8)

    expect(added.length).toBeGreaterThanOrEqual(1)
    const card = (await db.srsItems.get(added[0].id))!
    expect(card).toMatchObject({ category: 'user_blunder', fen: nf6.fenBefore, nextReviewDate: today })
    expect(card.solutionMoves[0]).toBe(nf6.best)
    expect(card.solutionMoves[0]).not.toBe('g8f6')
    const session = (await db.sessions.get(today))!
    expect(session.plan.warmup).toContain(card.id)

    // Re-analysing doesn't duplicate cards.
    const again = await analyzeStoredGame(game.id, engine, { depth: 6 })
    expect(again.added).toEqual([])
    expect(await db.srsItems.where('category').equals('user_blunder').count()).toBe(added.length)
  }, 60_000)
})
