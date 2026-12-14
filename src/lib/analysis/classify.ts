import type { Score } from '../../engine/uci'
import { cappedCp, winPercentOf } from './evaluation'

export type Classification = 'book' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder'

export const CLASSIFICATIONS: Record<Classification, { label: string; symbol: string; color: string; severity: number }> = {
  book: { label: 'Book', symbol: '📖', color: '#a8a29e', severity: 0 },
  best: { label: 'Best', symbol: '★', color: '#22c55e', severity: 0 },
  excellent: { label: 'Excellent', symbol: '!', color: '#4ade80', severity: 0 },
  good: { label: 'Good', symbol: '✓', color: '#84cc16', severity: 0 },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: '#facc15', severity: 1 },
  mistake: { label: 'Mistake', symbol: '?', color: '#f97316', severity: 2 },
  miss: { label: 'Miss', symbol: '✗', color: '#e879f9', severity: 2 },
  blunder: { label: 'Blunder', symbol: '??', color: '#ef4444', severity: 3 },
}

export interface ClassifyInput {
  inBook: boolean
  played: string
  bestMove: string | null
  /** Engine eval of the position before the move (best play), mover's POV. */
  bestScore: Score
  /** Engine eval after the played move, mover's POV. */
  playedScore: Score
}

export interface ClassifyResult {
  classification: Classification
  /** Capped centipawn loss vs. best play (≥ 0). */
  cpLoss: number
  /** Drop in win% for the mover (≥ 0). */
  winDrop: number
}

/**
 * Centipawn-loss classification with three guards:
 *  - forced mates: missing one is a Miss (or a Blunder if it now loses); allowing one is a Blunder;
 *  - Miss: best play was winning (≥ +2.00) but the move threw it back to roughly level;
 *  - win% damping (Lichess thresholds): moves that barely change the practical result (still crushing,
 *    or already lost) are never worse than Good/Inaccuracy, however many centipawns they shed.
 */
export function classifyMove(i: ClassifyInput): ClassifyResult {
  const best = cappedCp(i.bestScore)
  const played = cappedCp(i.playedScore)
  const cpLoss = Math.max(0, best - played)
  const winDrop = Math.max(0, winPercentOf(i.bestScore) - winPercentOf(i.playedScore))
  const out = (classification: Classification): ClassifyResult => ({ classification, cpLoss, winDrop })

  if (i.inBook) return out('book')
  // The engine's own choice loses nothing by definition. (A fresh search of the next position can
  // disagree with this one — horizon effects — and must not penalise the best move.)
  if (i.bestMove && i.played === i.bestMove) return { classification: 'best', cpLoss: 0, winDrop: 0 }

  const hadMate = i.bestScore.mate !== undefined && i.bestScore.mate > 0
  const keepsMate = i.playedScore.mate !== undefined && i.playedScore.mate > 0
  const allowsMate = i.playedScore.mate !== undefined && i.playedScore.mate <= 0
  const facedMate = i.bestScore.mate !== undefined && i.bestScore.mate <= 0
  if (hadMate && keepsMate) return out(i.playedScore.mate! <= i.bestScore.mate! + 1 ? 'excellent' : 'good')
  if (hadMate && !keepsMate) return out(played <= -200 ? 'blunder' : played >= 300 ? 'inaccuracy' : 'miss')
  if (allowsMate && !facedMate) return out('blunder')
  if (facedMate) return out(i.playedScore.mate === i.bestScore.mate ? 'excellent' : 'good') // lost by force anyway

  if (best >= 200 && played <= 80 && played > -150 && cpLoss >= 150) return out('miss')

  let c: Classification
  if (cpLoss <= 10) c = 'best'
  else if (cpLoss <= 30) c = 'excellent'
  else if (cpLoss <= 60) c = 'good'
  else if (cpLoss <= 120) c = 'inaccuracy'
  else if (cpLoss < 200) c = 'mistake'
  else c = 'blunder'

  const order: Classification[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder']
  // Lichess-style win% thresholds (5 / 10 / 15 points) cap the centipawn verdict.
  // Still clearly winning, or already clearly lost: the practical result hasn't changed.
  const decided = played >= 400 || best <= -400
  const cap = decided || winDrop < 5 ? 'good' : winDrop < 10 ? 'inaccuracy' : winDrop < 15 ? 'mistake' : 'blunder'
  if (order.indexOf(c) > order.indexOf(cap)) c = cap
  return out(c)
}

export const isKeyMoment = (c: Classification) => c === 'mistake' || c === 'miss' || c === 'blunder'
