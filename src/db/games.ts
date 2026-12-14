import { db, type GameRow } from './db'
import { recordFromPgn } from '../lib/chess/logic'
import { analyzeGame, extractBlunders, type Analyser, type GameAnalysis } from '../lib/analysis/review'
import { loadOpeningBook } from '../lib/analysis/openings'
import { dayKey } from '../lib/dates'
import { WARMUP_MAX } from '../lib/daily/plan'
import type { Color } from 'chess.js'

export async function importGame(opts: { pgn: string; userColor: Color; source?: GameRow['source']; bot?: GameRow['bot'] }): Promise<GameRow> {
  const record = recordFromPgn(opts.pgn) // throws a readable error for bad PGN
  if (record.moves.length < 2) throw new Error('This game has fewer than two moves — nothing to review.')
  const h = record.headers
  const named = (v: string | undefined, fallback: string) => (v && v.trim() && v.trim() !== '?' ? v.trim() : fallback)
  const game: GameRow = {
    id: `g-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
    source: opts.source ?? 'import',
    pgn: opts.pgn.trim(),
    white: named(h.White, 'White'),
    black: named(h.Black, 'Black'),
    result: h.Result ?? '*',
    date: h.Date,
    userColor: opts.userColor,
    plies: record.moves.length,
    bot: opts.bot,
  }
  await db.games.put(game)
  return game
}

/**
 * Analyse a stored game, save the review, and (once per game) convert the user's worst moves
 * into `user_blunder` SRS cards. If today's session is still open they join today's warm-up;
 * otherwise they lead tomorrow's.
 */
export async function analyzeStoredGame(id: string, engine: Analyser, opts: { depth?: number; onProgress?: (d: number, t: number) => void; signal?: AbortSignal } = {}) {
  const game = await db.games.get(id)
  if (!game) throw new Error('Game not found')
  const record = recordFromPgn(game.pgn)
  const analysis: GameAnalysis = await analyzeGame(record, engine, await loadOpeningBook(), opts)
  const today = dayKey()
  const opponent = game.userColor === 'w' ? game.black : game.white
  const cards = game.blunderCards ? [] : extractBlunders(id, analysis, game.userColor, today, { title: `vs ${opponent}` })
  await db.transaction('rw', db.games, db.srsItems, db.sessions, async () => {
    for (const c of cards) if (!(await db.srsItems.get(c.id))) await db.srsItems.put(c)
    await db.games.put({ ...game, analysis, blunderCards: game.blunderCards ?? cards.map((c) => c.id) })
    const session = await db.sessions.get(today)
    if (session && !session.completedAt && cards.length) {
      const warmup = [...session.plan.warmup]
      for (const c of cards) if (warmup.length < WARMUP_MAX && !warmup.includes(c.id)) warmup.push(c.id)
      await db.sessions.put({ ...session, plan: { ...session.plan, warmup } })
    }
  })
  return { analysis, added: cards }
}
