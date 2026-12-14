import { Chess } from 'chess.js'
import { parseUci } from '../chess/logic'

/** Row of the Lichess open puzzle database (CSV columns we use). */
export interface LichessPuzzleRow {
  PuzzleId: string
  FEN: string
  /** UCI moves; the FIRST is the opponent's move that sets up the puzzle. */
  Moves: string
  Rating: number
  Themes: string
  GameUrl?: string
}

/** Normalized puzzle: `fen` is the position the solver faces. */
export interface Puzzle {
  id: string
  setupFen: string
  setupMove: string
  fen: string
  solutionMoves: string[]
  rating: number
  themes: string[]
  url?: string
}

export function fromLichess(row: LichessPuzzleRow): Puzzle {
  const [setupMove, ...solutionMoves] = row.Moves.trim().split(/\s+/)
  const chess = new Chess(row.FEN)
  const setup = parseUci(setupMove)
  if (!setup) throw new Error(`Puzzle ${row.PuzzleId}: bad setup move ${setupMove}`)
  chess.move(setup)
  return {
    id: row.PuzzleId,
    setupFen: row.FEN,
    setupMove,
    fen: chess.fen(),
    solutionMoves,
    rating: Number(row.Rating),
    themes: row.Themes.trim().split(/\s+/).filter(Boolean),
    url: row.GameUrl,
  }
}

/** Parse the Lichess CSV export (header row required). Handy for importing bigger sets later. */
export function parseLichessCsv(csv: string): LichessPuzzleRow[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/)
  const cols = header.split(',')
  const idx = (name: string) => cols.indexOf(name)
  return lines
    .filter(Boolean)
    .map((l) => l.split(','))
    .map((f) => ({
      PuzzleId: f[idx('PuzzleId')],
      FEN: f[idx('FEN')],
      Moves: f[idx('Moves')],
      Rating: Number(f[idx('Rating')]),
      Themes: f[idx('Themes')] ?? '',
      GameUrl: idx('GameUrl') >= 0 ? f[idx('GameUrl')] : undefined,
    }))
}

const LABELS: Record<string, string> = {
  mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3', mate: 'Checkmate', fork: 'Fork', pin: 'Pin', skewer: 'Skewer',
  hangingPiece: 'Hanging piece', trappedPiece: 'Trapped piece', discoveredAttack: 'Discovered attack', deflection: 'Deflection',
  attraction: 'Attraction', sacrifice: 'Sacrifice', backRankMate: 'Back-rank mate', underPromotion: 'Underpromotion',
  capturingDefender: 'Capture the defender', intermezzo: 'Intermezzo', interference: 'Interference', overloading: 'Overloading',
  clearance: 'Clearance', xRayAttack: 'X-ray', advancedPawn: 'Advanced pawn', kingsideAttack: 'Kingside attack',
  queensideAttack: 'Queenside attack', endgame: 'Endgame', middlegame: 'Middlegame', opening: 'Opening',
  crushing: 'Crushing', advantage: 'Advantage', oneMove: 'One move', short: 'Short', long: 'Long', veryLong: 'Very long', pieceEndgame: 'Piece endgame',
}
export const themeLabel = (t: string) => LABELS[t] ?? t.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
/** Themes worth showing as the puzzle's "motif" (skip length/phase/eval buckets). */
export const MOTIF_EXCLUDE = new Set(['advantage', 'crushing', 'oneMove', 'short', 'long', 'veryLong', 'endgame', 'middlegame', 'opening', 'mate'])
