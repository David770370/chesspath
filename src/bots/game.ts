import { Chess, type Color, type Move } from 'chess.js'
import { recordToPgn, START_FEN } from '../lib/chess/logic'
import type { Bot } from './bots'
import { sampleMove, type MaiaPrediction } from './maia'

export type Result = '1-0' | '0-1' | '1/2-1/2'
export interface Ending {
  result: Result
  /** Human-readable reason, e.g. "Checkmate", "Pip resigned". */
  reason: string
}

/** Saved in localStorage so a refresh doesn't lose the game. */
export interface BotGameState {
  botId: string
  userColor: Color
  moves: string[] // UCI
  startedAt: number
  /** Bot turns in a row where Maia thought it was clearly lost (drives resignation). */
  hopeless: number
  ending?: Ending
}

export function movesOf(state: BotGameState): Move[] {
  const c = new Chess(START_FEN)
  return state.moves.map((u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }))
}

export function chessOf(state: BotGameState): Chess {
  const c = new Chess(START_FEN)
  for (const u of state.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
  return c
}

/** Rules endings (mate, stalemate, repetition, 50 moves, insufficient material). */
export function ruleEnding(c: Chess): Ending | undefined {
  if (c.isCheckmate()) return { result: c.turn() === 'w' ? '0-1' : '1-0', reason: 'Checkmate' }
  if (c.isStalemate()) return { result: '1/2-1/2', reason: 'Stalemate' }
  if (c.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'Insufficient material' }
  if (c.isThreefoldRepetition()) return { result: '1/2-1/2', reason: 'Threefold repetition' }
  if (c.isDrawByFiftyMoves()) return { result: '1/2-1/2', reason: '50-move rule' }
  return undefined
}

export const RESIGN_VALUE = 0.04
export const RESIGN_STREAK = 3

/**
 * The bot's turn: sample a human-like move from Maia's policy, or resign after several turns in a
 * row where Maia's own value head says the game is hopeless (humans resign; they don't play on to mate
 * a queen down). Never resigns in the first 20 moves of the game.
 */
export function botTurn(pred: MaiaPrediction, state: BotGameState, rand = Math.random): { kind: 'move'; uci: string; hopeless: number } | { kind: 'resign' } {
  const hopeless = pred.value < RESIGN_VALUE ? state.hopeless + 1 : 0
  if (hopeless >= RESIGN_STREAK && state.moves.length >= 40) return { kind: 'resign' }
  return { kind: 'move', uci: sampleMove(pred.policy, rand), hopeless }
}

/** Draw offers: the bot accepts when it judges the game level (or worse for itself) after move 20. */
export function acceptsDraw(pred: MaiaPrediction, plies: number): boolean {
  return plies >= 40 && pred.value <= 0.6
}

export function botGamePgn(state: BotGameState, bot: Bot, userName = 'You'): string {
  const d = new Date(state.startedAt)
  const pad = (n: number) => String(n).padStart(2, '0')
  const headers: Record<string, string> = {
    Event: `ChessPath vs ${bot.name}`,
    Site: 'ChessPath',
    Date: `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`,
    White: state.userColor === 'w' ? userName : `${bot.name} (Maia ${bot.elo})`,
    Black: state.userColor === 'b' ? userName : `${bot.name} (Maia ${bot.elo})`,
    Result: state.ending?.result ?? '*',
  }
  if (state.userColor === 'w') headers.BlackElo = String(bot.elo)
  else headers.WhiteElo = String(bot.elo)
  if (state.ending) headers.Termination = state.ending.reason
  return recordToPgn({ startFen: START_FEN, moves: movesOf(state), headers })
}

/** Score from the user's side: 1 win, ½ draw, 0 loss. */
export function userScore(e: Ending, userColor: Color): number {
  if (e.result === '1/2-1/2') return 0.5
  return (e.result === '1-0') === (userColor === 'w') ? 1 : 0
}
