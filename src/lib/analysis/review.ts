/**
 * Game Review pipeline: run Stockfish over every position of a game, then derive
 * per-move classifications, accuracy (overall + by phase), opening info, coach notes,
 * and blunder puzzles for the SRS warm-up.
 */
import type { Color } from 'chess.js'
import type { AnalysisResult, Score } from '../../engine/uci'
import { flip } from '../../engine/uci'
import type { GameRecord } from '../chess/types'
import { classifyMove, isKeyMoment, type Classification } from './classify'
import { aggregateAccuracy, moveAccuracy, winPercentOf } from './evaluation'
import { phaseOf, type Phase } from './phase'
import { identifyOpening, type OpeningBook, type OpeningInfo } from './openings'
import { explainMove, playLine, type CoachNote } from './coach'
import { cappedCp } from './evaluation'
import type { SRSItem } from '../srs/types'
import { newSm2State } from '../srs/sm2'
import type { DayKey } from '../dates'

export interface PlyAnalysis {
  ply: number
  color: Color
  san: string
  uci: string
  fenBefore: string
  fenAfter: string
  /** White's POV, for graphs and the eval bar. */
  evalBefore: Score
  evalAfter: Score
  /** Mover's POV. */
  bestScore: Score
  playedScore: Score
  best: string | null
  bestSan: string | null
  bestPv: string[]
  /** Second engine choice (mover POV), used to accept near-equal alternatives in retries. */
  second?: { uci: string; score: Score }
  refutation: string[]
  classification: Classification
  cpLoss: number
  winDrop: number
  accuracy: number
  phase: Phase
  note: CoachNote
}

export type PhaseAccuracy = { overall: number | null } & Record<Phase, number | null>

export interface GameAnalysis {
  depth: number
  plies: PlyAnalysis[]
  accuracy: Record<Color, PhaseAccuracy>
  opening: OpeningInfo | null
  counts: Record<Color, Partial<Record<Classification, number>>>
  analyzedAt: number
}

export interface Analyser {
  analyse(fen: string, opts: { depth?: number; multipv?: number; signal?: AbortSignal }): Promise<AnalysisResult>
}

const whitePov = (s: Score, sideToMove: Color): Score => (sideToMove === 'w' ? s : flip(s))

/** Score of a position for the side that just moved into it. Mate-delivered is "mate in 1" for the mover. */
function scoreForMover(after: AnalysisResult): Score {
  const s = after.lines[0]?.score ?? { cp: 0 }
  if (s.mate === 0) return { mate: 1 }
  return flip(s)
}

export async function analyzeGame(
  record: GameRecord,
  engine: Analyser,
  book: OpeningBook,
  opts: { depth?: number; onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {},
): Promise<GameAnalysis> {
  const depth = opts.depth ?? 12
  const fens = [record.startFen, ...record.moves.map((m) => m.after)]
  const results: AnalysisResult[] = []
  for (const [i, fen] of fens.entries()) {
    results.push(await engine.analyse(fen, { depth, multipv: 2, signal: opts.signal }))
    opts.onProgress?.(i + 1, fens.length)
  }
  const opening = identifyOpening(record.startFen, record.moves, book)

  const plies: PlyAnalysis[] = record.moves.map((m, i) => {
    const before = results[i]
    const after = results[i + 1]
    const bestScore = before.lines[0]?.score ?? { cp: 0 }
    const playedScore = scoreForMover(after)
    const uci = `${m.from}${m.to}${m.promotion ?? ''}`
    const inBook = opening ? i < opening.bookPlies : false
    const { classification, cpLoss, winDrop } = classifyMove({ inBook, played: uci, bestMove: before.bestmove, bestScore, playedScore })
    const bestPv = before.lines[0]?.pv ?? []
    const refutation = after.lines[0]?.pv ?? []
    const note = explainMove({ fenBefore: m.before, played: m, classification, bestMove: before.bestmove, bestPv, bestScore, playedScore, refutation, openingName: opening?.name })
    const second = before.lines[1] ? { uci: before.lines[1].pv[0], score: before.lines[1].score } : undefined
    return {
      ply: i,
      color: m.color,
      san: m.san,
      uci,
      fenBefore: m.before,
      fenAfter: m.after,
      evalBefore: whitePov(bestScore, m.color),
      evalAfter: whitePov(playedScore, m.color),
      bestScore,
      playedScore,
      best: before.bestmove,
      bestSan: before.bestmove ? (playLine(m.before, [before.bestmove]).moves[0]?.san ?? null) : null,
      bestPv,
      second,
      refutation,
      classification,
      cpLoss,
      winDrop,
      accuracy: inBook ? 100 : Math.round(moveAccuracy(winPercentOf(bestScore), winPercentOf(bestScore) - winDrop) * 10) / 10,
      phase: phaseOf(m.before, i, inBook),
      note,
    }
  })

  const accuracy = {} as Record<Color, PhaseAccuracy>
  const counts = {} as GameAnalysis['counts']
  for (const color of ['w', 'b'] as Color[]) {
    const mine = plies.filter((p) => p.color === color)
    accuracy[color] = {
      overall: aggregateAccuracy(mine.map((p) => p.accuracy)),
      opening: aggregateAccuracy(mine.filter((p) => p.phase === 'opening').map((p) => p.accuracy)),
      middlegame: aggregateAccuracy(mine.filter((p) => p.phase === 'middlegame').map((p) => p.accuracy)),
      endgame: aggregateAccuracy(mine.filter((p) => p.phase === 'endgame').map((p) => p.accuracy)),
    }
    counts[color] = {}
    for (const p of mine) counts[color][p.classification] = (counts[color][p.classification] ?? 0) + 1
  }
  return { depth, plies, accuracy, opening, counts, analyzedAt: Date.now() }
}

/** White-POV centipawns per position (for the evaluation graph). */
export function evalSeries(a: GameAnalysis): number[] {
  if (!a.plies.length) return []
  return [cappedCp(a.plies[0].evalBefore), ...a.plies.map((p) => cappedCp(p.evalAfter))]
}

export const keyMoments = (a: GameAnalysis, color: Color) => a.plies.filter((p) => p.color === color && isKeyMoment(p.classification))

/**
 * Module D: turn the user's worst moves (Δ ≥ 200 cp → Blunder, or a missed forced mate/win → Miss)
 * into `user_blunder` SRS cards, due today so they appear in the next Daily Warm-Up.
 */
export function extractBlunders(gameId: string, a: GameAnalysis, userColor: Color, today: DayKey, opts: { max?: number; title?: string } = {}): SRSItem[] {
  const max = opts.max ?? 3
  return a.plies
    .filter((p) => p.color === userColor && p.best && (p.classification === 'blunder' || p.classification === 'miss' || (p.classification === 'mistake' && p.cpLoss >= 200)))
    .sort((x, y) => y.winDrop - x.winDrop || y.cpLoss - x.cpLoss)
    .slice(0, max)
    .map((p) => {
      const mate = p.bestScore.mate
      // Forced mates are replayed in full (all moves forced); otherwise the key move is the puzzle.
      const solution = mate !== undefined && mate > 0 && mate <= 3 ? p.bestPv.slice(0, mate * 2 - 1) : [p.best!]
      const alt = p.second && solution.length === 1 && p.second.score.mate === undefined && p.bestScore.mate === undefined && cappedCp(p.bestScore) - cappedCp(p.second.score) <= 30 ? [p.second.uci] : []
      const moveNo = Math.floor(p.ply / 2) + 1
      return {
        id: `game:${gameId}:${p.ply}`,
        category: 'user_blunder' as const,
        fen: p.fenBefore,
        solutionMoves: solution,
        alsoAccept: alt,
        themeTags: [p.classification, p.note.motif],
        rating: 1000,
        ...newSm2State(today, 0),
        createdAt: today,
        source: { kind: 'game' as const, ref: gameId },
        title: `${opts.title ?? 'From your game'} — move ${moveNo}${p.color === 'b' ? '…' : '.'} You played ${p.san}. Find the better move.`,
      }
    })
}
