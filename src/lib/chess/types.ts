import type { Move, Square } from 'chess.js'

export type { Move, Square }
export type Side = 'white' | 'black'
export type PromotionPiece = 'q' | 'r' | 'b' | 'n'

/** A move request coming from the board or from code (UCI-like). */
export interface MoveInput {
  from: Square
  to: Square
  promotion?: PromotionPiece
}

/**
 * Serializable game record. Positions are derived from `startFen` + `moves`,
 * so this is the single source of truth for a game (and maps cleanly to a DB row later).
 */
export interface GameRecord {
  startFen: string
  moves: Move[]
  headers: Record<string, string>
}

export type GameStatus =
  | { kind: 'playing'; turn: Side; inCheck: boolean }
  | { kind: 'checkmate'; winner: Side }
  | { kind: 'draw'; reason: 'stalemate' | 'insufficient material' | 'threefold repetition' | 'fifty-move rule' | 'draw' }
