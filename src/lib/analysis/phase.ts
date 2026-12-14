import type { PieceSymbol } from 'chess.js'

export type Phase = 'opening' | 'middlegame' | 'endgame'

const VALUE: Partial<Record<PieceSymbol, number>> = { n: 3, b: 3, r: 5, q: 9 }

/** Non-pawn material per side from a FEN board. */
export function material(fen: string): { w: number; b: number; minorsMajors: number } {
  let w = 0, b = 0, minorsMajors = 0
  for (const ch of fen.split(' ')[0]) {
    const v = VALUE[ch.toLowerCase() as PieceSymbol]
    if (!v) continue
    minorsMajors++
    if (ch === ch.toUpperCase()) w += v
    else b += v
  }
  return { w, b, minorsMajors }
}

/**
 * Phase of the position *before* a move.
 * Endgame: ≤ 6 minor/major pieces left, or both sides ≤ 13 points of pieces (e.g. R+B vs R+N).
 * Opening: still in book, or within the first 12 moves with most pieces on the board.
 */
export function phaseOf(fen: string, ply: number, inBook: boolean): Phase {
  const m = material(fen)
  if (m.minorsMajors <= 6 || (m.w <= 13 && m.b <= 13)) return 'endgame'
  if (inBook || (ply < 24 && m.minorsMajors >= 12)) return 'opening'
  return 'middlegame'
}
