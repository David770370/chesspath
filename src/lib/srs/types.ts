import type { DayKey } from '../dates'

export type SRSCategory = 'opening' | 'middlegame' | 'endgame' | 'tactic' | 'user_blunder'

/**
 * One reviewable card: a puzzle, an opening line, an endgame drill or a blunder from the user's games.
 * `fen` is the position the user faces (user to move); `solutionMoves` alternates
 * user, opponent, user… in UCI. Optional `setupMove` is the opponent move that leads into `fen`
 * (Lichess puzzles start with it, and showing it gives context).
 */
export interface SRSItem {
  id: string
  category: SRSCategory
  fen: string
  setupFen?: string
  setupMove?: string
  solutionMoves: string[]
  /** Other first moves accepted as correct (near-equal engine alternatives). */
  alsoAccept?: string[]
  themeTags: string[]
  rating: number
  /** SM-2 state */
  easeFactor: number
  interval: number
  repetitions: number
  nextReviewDate: DayKey
  /** Bookkeeping */
  lapses: number
  lastReviewed?: DayKey
  createdAt: DayKey
  /** Where the card came from: a catalog puzzle, a lesson task, a game (M3)… */
  source: { kind: 'puzzle' | 'lesson' | 'game'; ref: string }
  title?: string
}

/** Outcome of one attempt at a card, as reported by the puzzle player. */
export interface ReviewResult {
  solved: boolean
  /** Solved with no wrong moves and no hints. */
  firstTry: boolean
  usedHint: boolean
  ms: number
}
