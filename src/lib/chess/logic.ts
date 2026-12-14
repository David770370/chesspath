/**
 * Pure chess helpers built on chess.js. No React, no DOM: everything here is unit-tested
 * and reused by later milestones (puzzles, SRS, Stockfish review, bots).
 */
import { Chess, DEFAULT_POSITION, SQUARES, validateFen } from 'chess.js'
import type { Color, Move, PieceSymbol, Square } from 'chess.js'
import type { GameRecord, GameStatus, MoveInput, PromotionPiece, Side } from './types'

export const START_FEN = DEFAULT_POSITION

export const sideOf = (c: Color): Side => (c === 'w' ? 'white' : 'black')
export const colorOf = (s: Side): Color => (s === 'white' ? 'w' : 'b')

/** Legal destinations in chessground's `Map<orig, dest[]>` format. */
export function legalDests(chess: Chess): Map<Square, Square[]> {
  const dests = new Map<Square, Square[]>()
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from)
    if (list) {
      if (!list.includes(m.to)) list.push(m.to)
    } else dests.set(m.from, [m.to])
  }
  return dests
}

/** True when moving orig->dest is a pawn reaching the last rank (needs a promotion choice). */
export function isPromotionMove(chess: Chess, from: Square, to: Square): boolean {
  const piece = chess.get(from)
  if (!piece || piece.type !== 'p') return false
  return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1')
}

export function toUci(m: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`
}

const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/

export function parseUci(uci: string): MoveInput | null {
  const m = UCI_RE.exec(uci.trim().toLowerCase())
  if (!m) return null
  return { from: m[1] as Square, to: m[2] as Square, promotion: m[3] as PromotionPiece | undefined }
}

/** Play a UCI sequence from a FEN; returns verbose moves or throws on the first illegal one. */
export function playUciLine(fen: string, uciMoves: string[]): Move[] {
  const chess = new Chess(fen)
  return uciMoves.map((uci) => {
    const input = parseUci(uci)
    if (!input) throw new Error(`Malformed UCI move: ${uci}`)
    try {
      return chess.move(input)
    } catch {
      throw new Error(`Illegal move ${uci} in ${chess.fen()}`)
    }
  })
}

export function checkFen(fen: string): { ok: true } | { ok: false; error: string } {
  const res = validateFen(fen.trim())
  return res.ok ? { ok: true } : { ok: false, error: res.error ?? 'Invalid FEN' }
}

export function fenAtPly(record: GameRecord, ply: number): string {
  if (ply <= 0 || record.moves.length === 0) return record.startFen
  return record.moves[Math.min(ply, record.moves.length) - 1].after
}

export function chessAtPly(record: GameRecord, ply: number): Chess {
  return new Chess(fenAtPly(record, ply))
}

export function newRecord(fen: string = START_FEN): GameRecord {
  return { startFen: new Chess(fen.trim()).fen(), moves: [], headers: {} }
}

/** Parse a PGN into a GameRecord. Throws with a readable message on failure. */
export function recordFromPgn(pgn: string): GameRecord {
  const chess = new Chess()
  try {
    chess.loadPgn(pgn.trim())
  } catch (e) {
    throw new Error(`Could not parse PGN: ${summarizePgnError((e as Error).message)}`)
  }
  const moves = chess.history({ verbose: true })
  const headers = Object.fromEntries(
    Object.entries(chess.getHeaders()).filter(([, v]) => v != null && v !== ''),
  ) as Record<string, string>
  const startFen = moves.length ? moves[0].before : chess.fen()
  return { startFen, moves, headers }
}

/** chess.js parse errors list the whole grammar; keep just the useful part. */
function summarizePgnError(msg: string): string {
  const found = /but "(.+?)" found/.exec(msg)
  if (found) return `unexpected "${found[1]}"`
  return msg.length > 120 ? `${msg.slice(0, 120)}…` : msg
}

/** Serialize a GameRecord (optionally truncated to `ply`) back to PGN. */
export function recordToPgn(record: GameRecord, ply = record.moves.length): string {
  const chess = new Chess(record.startFen)
  for (const [k, v] of Object.entries(record.headers)) chess.setHeader(k, v)
  for (const m of record.moves.slice(0, ply)) chess.move(m.san)
  return chess.pgn()
}

export function gameStatus(chess: Chess): GameStatus {
  if (chess.isCheckmate()) return { kind: 'checkmate', winner: chess.turn() === 'w' ? 'black' : 'white' }
  if (chess.isStalemate()) return { kind: 'draw', reason: 'stalemate' }
  if (chess.isInsufficientMaterial()) return { kind: 'draw', reason: 'insufficient material' }
  if (chess.isThreefoldRepetition()) return { kind: 'draw', reason: 'threefold repetition' }
  if (chess.isDrawByFiftyMoves()) return { kind: 'draw', reason: 'fifty-move rule' }
  if (chess.isDraw()) return { kind: 'draw', reason: 'draw' }
  return { kind: 'playing', turn: sideOf(chess.turn()), inCheck: chess.isCheck() }
}

export function describeStatus(s: GameStatus): string {
  switch (s.kind) {
    case 'checkmate':
      return `Checkmate — ${s.winner === 'white' ? 'White' : 'Black'} wins`
    case 'draw':
      return `Draw by ${s.reason}`
    case 'playing':
      return `${s.turn === 'white' ? 'White' : 'Black'} to move${s.inCheck ? ' (check)' : ''}`
  }
}

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
}
export const pieceName = (p: PieceSymbol) => PIECE_NAMES[p]

export interface HangingPiece {
  square: Square
  type: PieceSymbol
  color: Color
  attackers: Square[]
}

/**
 * Pieces (kings excluded) that are attacked by the opponent and not defended at all.
 * Deliberately simple: this is the seed of Module F's "Hanging Piece" heuristic.
 */
export function hangingPieces(chess: Chess, color?: Color): HangingPiece[] {
  const out: HangingPiece[] = []
  for (const sq of SQUARES) {
    const piece = chess.get(sq)
    if (!piece || piece.type === 'k') continue
    if (color && piece.color !== color) continue
    const enemy: Color = piece.color === 'w' ? 'b' : 'w'
    const attackers = chess.attackers(sq, enemy)
    if (attackers.length === 0) continue
    if (chess.attackers(sq, piece.color).length > 0) continue
    out.push({ square: sq, type: piece.type, color: piece.color, attackers })
  }
  return out
}

/** All captures available to the side to move (used for the "threats" overlay). */
export function availableCaptures(chess: Chess): Move[] {
  return chess.moves({ verbose: true }).filter((m) => m.isCapture())
}

/** Squares of the king in check, if any (chessground's `check` highlight). */
export function checkedKingSquare(chess: Chess): Square | undefined {
  if (!chess.isCheck()) return undefined
  const turn = chess.turn()
  return SQUARES.find((sq) => {
    const p = chess.get(sq)
    return p?.type === 'k' && p.color === turn
  })
}
