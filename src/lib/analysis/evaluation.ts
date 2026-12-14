import type { Score } from '../../engine/uci'

/**
 * Evaluation maths shared by Game Review, the blunder extractor and the endgame simulator.
 * `Score` is always from a stated point of view; helpers below take mover/white POV explicitly.
 */
export const CP_CAP = 1000
export const MATE_CP = 10_000

/** Collapse a score to centipawns for arithmetic: mates become ±(10000 − distance). */
export function scoreToCp(s: Score): number {
  if (s.mate !== undefined) {
    if (s.mate === 0) return -MATE_CP // side to move is mated
    return Math.sign(s.mate) * (MATE_CP - Math.abs(s.mate) * 10)
  }
  return s.cp
}

/** Same, clamped to ±1000: used for centipawn-loss so a lost-anyway position isn't a "blunder" of 9000cp. */
export const cappedCp = (s: Score) => Math.max(-CP_CAP, Math.min(CP_CAP, scoreToCp(s)))

/** Lichess win-percentage model (0–100) from the mover's centipawns. */
export function winPercent(cp: number): number {
  const c = Math.max(-CP_CAP, Math.min(CP_CAP, cp))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1)
}

export const winPercentOf = (s: Score) => (s.mate !== undefined ? (s.mate > 0 ? 100 : 0) : winPercent(s.cp))

/** Lichess move accuracy (0–100) from the mover's win% before and after the move. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  const drop = Math.max(0, winBefore - winAfter)
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669 + 1 // +1 "uncertainty bonus", as Lichess
  return Math.max(0, Math.min(100, raw))
}

/** Game/phase accuracy: mean of arithmetic and harmonic means (harmonic punishes big mistakes). */
export function aggregateAccuracy(values: number[]): number | null {
  if (values.length === 0) return null
  const arith = values.reduce((a, b) => a + b, 0) / values.length
  const harm = values.length / values.reduce((a, v) => a + 1 / Math.max(v, 1), 0)
  return Math.round(((arith + harm) / 2) * 10) / 10
}

/** Human-readable evaluation from White's POV: "+1.3", "-0.4", "#3", "#-2". */
export function formatEval(s: Score): string {
  if (s.mate !== undefined) return s.mate === 0 ? '#' : `#${s.mate}`
  const v = s.cp / 100
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`
}
