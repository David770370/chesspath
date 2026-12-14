import type { Chess } from 'chess.js'
import type { Score } from '../../engine/uci'
import { scoreToCp } from '../analysis/evaluation'
import type { EndgameDrill } from './drills'

export type Verdict = { kind: 'continue' } | { kind: 'success'; text: string } | { kind: 'fail'; text: string }

const drawReason = (c: Chess) =>
  c.isStalemate() ? 'Stalemate!' : c.isInsufficientMaterial() ? 'Not enough material left to mate.' : c.isThreefoldRepetition() ? 'Draw by repetition.' : c.isDrawByFiftyMoves() ? 'Draw by the 50-move rule.' : 'The game is drawn.'

/**
 * Judge the position after a move (user's or engine's).
 * `userScore` is the engine eval from the user's point of view (omit after the engine's own move).
 * The strict rule: in a win drill the eval must stay clearly winning; in a draw drill it must not become lost.
 */
export function judge(drill: EndgameDrill, c: Chess, opts: { userScore?: Score; userMoved: boolean; promoted?: boolean; userMoves: number }): Verdict {
  const userToMove = c.turn() === drill.user
  if (c.isCheckmate()) {
    return userToMove ? { kind: 'fail', text: 'You were checkmated.' } : drill.goal === 'win' ? { kind: 'success', text: 'Checkmate — drill complete!' } : { kind: 'success', text: 'You even won it!' }
  }
  if (c.isDraw()) {
    return drill.goal === 'draw' ? { kind: 'success', text: `${drawReason(c)} You held the draw!` } : { kind: 'fail', text: `${drawReason(c)} The win slipped away.` }
  }
  const threshold = drill.failBelow ?? 150
  if (opts.userScore) {
    const cp = scoreToCp(opts.userScore)
    if (drill.goal === 'win' && cp < threshold) return { kind: 'fail', text: 'That move lets the win slip — the position is now a draw (or worse).' }
    if (drill.goal === 'draw' && cp < -threshold) return { kind: 'fail', text: 'That move loses — the position is no longer a draw.' }
    if (drill.goal === 'win' && drill.successOn === 'promote' && opts.promoted && opts.userMoved) return { kind: 'success', text: 'Promoted while keeping a winning position — drill complete!' }
  }
  if (drill.goal === 'draw' && drill.surviveMoves && opts.userMoves >= drill.surviveMoves && !userToMove) {
    return { kind: 'success', text: `You held for ${drill.surviveMoves} moves — that’s a draw!` }
  }
  return { kind: 'continue' }
}
