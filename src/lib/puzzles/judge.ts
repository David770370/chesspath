import { Chess } from 'chess.js'
import { parseUci } from '../chess/logic'

export type Judgement = 'correct' | 'wrong' | 'illegal'

/**
 * Is `uci` an acceptable answer at user ply `ply` of `solution`, from position `fen`?
 *  - the expected move, or one of `alsoAccept` on the first move;
 *  - on the final move, any checkmate (Lichess's rule: all mates are correct).
 */
export function judgeMove(fen: string, solution: string[], ply: number, uci: string, alsoAccept: string[] = []): Judgement {
  const chess = new Chess(fen)
  const input = parseUci(uci)
  if (!input) return 'illegal'
  try {
    chess.move(input)
  } catch {
    return 'illegal'
  }
  if (uci === solution[ply]) return 'correct'
  if (ply === 0 && alsoAccept.includes(uci)) return 'correct'
  if (ply === solution.length - 1 && chess.isCheckmate()) return 'correct'
  return 'wrong'
}
