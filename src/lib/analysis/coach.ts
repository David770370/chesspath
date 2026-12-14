/**
 * Chess Concept Analyzer: deterministic, rule-based explanations of engine output.
 * Stockfish only gives numbers and a principal variation (PV); these rules inspect that PV and the
 * board (via chess.js) to say *why* a move was good or bad, with board arrows.
 */
import { Chess, SQUARES, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import type { Score } from '../../engine/uci'
import type { Classification } from './classify'
import { parseUci, pieceName } from '../chess/logic'

export type Brush = 'green' | 'red' | 'blue' | 'yellow'
export interface CoachShape { orig: Square; dest?: Square; brush: Brush }

export type Motif =
  | 'book' | 'best' | 'good' | 'mate-allowed' | 'hanging' | 'fork' | 'pin' | 'skewer' | 'discovered'
  | 'material' | 'king-safety' | 'missed-mate' | 'missed-win' | 'positional'

export interface CoachNote {
  motif: Motif
  /** Safe to show before the user retries: never reveals the best move. */
  text: string
  /** Shown once the solution is revealed. */
  solutionText?: string
  shapes: CoachShape[]
}

export interface CoachInput {
  fenBefore: string
  played: Move
  classification: Classification
  bestMove: string | null
  /** Engine PV from fenBefore (starts with bestMove). */
  bestPv: string[]
  /** Mover's POV */
  bestScore: Score
  playedScore: Score
  /** Engine PV from the position after the played move (opponent moves first). */
  refutation: string[]
  openingName?: string
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const opp = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const name = (p: PieceSymbol) => pieceName(p)
const lower = (p: PieceSymbol) => pieceName(p).toLowerCase()

/** Play a UCI line, returning SAN moves (stops at the first illegal move). */
export function playLine(fen: string, uci: string[], max = uci.length): { moves: Move[]; chess: Chess } {
  const chess = new Chess(fen)
  const moves: Move[] = []
  for (const u of uci.slice(0, max)) {
    const input = parseUci(u)
    if (!input) break
    try {
      moves.push(chess.move(input))
    } catch {
      break
    }
  }
  return { moves, chess }
}

export const lineSan = (fen: string, uci: string[], max = 6) => {
  const { moves } = playLine(fen, uci, max)
  const startNo = Number(fen.split(' ')[5]) || 1
  const black = fen.split(' ')[1] === 'b'
  return moves
    .map((m, i) => {
      const ply = i + (black ? 1 : 0)
      const no = startNo + Math.floor(ply / 2)
      return ply % 2 === 0 ? `${no}. ${m.san}` : i === 0 ? `${no}… ${m.san}` : m.san
    })
    .join(' ')
}

function materialOf(chess: Chess, color: Color): number {
  let sum = 0
  for (const sq of SQUARES) {
    const p = chess.get(sq)
    if (p && p.color === color && p.type !== 'k') sum += VALUE[p.type]
  }
  return sum
}

/** Mover pieces (≥ minor, or the king) attacked by the piece standing on `from`. */
function targetsOf(chess: Chess, from: Square, mover: Color): { sq: Square; type: PieceSymbol }[] {
  const attacker = chess.get(from)
  if (!attacker) return []
  const out: { sq: Square; type: PieceSymbol }[] = []
  for (const sq of SQUARES) {
    const p = chess.get(sq)
    if (!p || p.color !== mover) continue
    if (!chess.attackers(sq, attacker.color).includes(from)) continue
    const loose = chess.attackers(sq, mover).length === 0
    if (p.type === 'k' || (VALUE[p.type] >= 3 && (VALUE[p.type] > VALUE[attacker.type] || loose))) out.push({ sq, type: p.type })
  }
  return out
}

const RAYS: Record<'b' | 'r' | 'q', [number, number][]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]],
}

/** Pins and skewers created by a slider standing on `from`. */
function lineTactic(chess: Chess, from: Square, mover: Color): { kind: 'pin' | 'skewer'; front: Square; back: Square; frontType: PieceSymbol; backType: PieceSymbol } | null {
  const p = chess.get(from)
  if (!p || !(p.type === 'b' || p.type === 'r' || p.type === 'q')) return null
  const f0 = from.charCodeAt(0) - 97
  const r0 = Number(from[1]) - 1
  for (const [df, dr] of RAYS[p.type]) {
    const hits: { sq: Square; type: PieceSymbol; color: Color }[] = []
    for (let f = f0 + df, r = r0 + dr; f >= 0 && f < 8 && r >= 0 && r < 8 && hits.length < 2; f += df, r += dr) {
      const sq = `${String.fromCharCode(97 + f)}${r + 1}` as Square
      const q = chess.get(sq)
      if (q) hits.push({ sq, type: q.type, color: q.color })
    }
    if (hits.length < 2 || hits[0].color !== mover || hits[1].color !== mover) continue
    const [a, b] = hits
    if (VALUE[a.type] < VALUE[b.type] && VALUE[b.type] >= 5 && VALUE[a.type] < VALUE[p.type] + 1) return { kind: 'pin', front: a.sq, back: b.sq, frontType: a.type, backType: b.type }
    if (VALUE[a.type] > VALUE[b.type] && VALUE[a.type] >= 9 && VALUE[b.type] >= 3) return { kind: 'skewer', front: a.sq, back: b.sq, frontType: a.type, backType: b.type }
  }
  return null
}

/** A different opponent piece newly attacking a valuable mover piece after `m` (a discovered attack). */
function discovered(before: Chess, after: Chess, m: Move, mover: Color): { by: Square; target: Square; type: PieceSymbol } | null {
  for (const sq of SQUARES) {
    const p = after.get(sq)
    if (!p || p.color !== mover || (p.type !== 'k' && VALUE[p.type] < 5)) continue
    const was = new Set(before.attackers(sq, opp(mover)))
    const fresh = after.attackers(sq, opp(mover)).filter((a) => a !== m.to && !was.has(a))
    if (fresh.length) return { by: fresh[0], target: sq, type: p.type }
  }
  return null
}

function kingSquare(chess: Chess, color: Color): Square | undefined {
  return SQUARES.find((sq) => {
    const p = chess.get(sq)
    return p?.type === 'k' && p.color === color
  })
}

/** Did the move push a pawn from in front of its own king? */
function weakensShelter(fenBefore: string, played: Move): boolean {
  if (played.piece !== 'p') return false
  const k = kingSquare(new Chess(fenBefore), played.color)
  if (!k) return false
  const homeRank = played.color === 'w' ? 1 : 8
  const nearHome = Math.abs(Number(k[1]) - homeRank) <= 1
  return nearHome && Math.abs(k.charCodeAt(0) - played.from.charCodeAt(0)) <= 2
}

export function explainMove(i: CoachInput): CoachNote {
  const mover = i.played.color
  const fenAfter = i.played.after
  const bestSan = i.bestMove ? (playLine(i.fenBefore, [i.bestMove]).moves[0]?.san ?? i.bestMove) : null
  const bestArrow: CoachShape[] = i.bestMove ? [{ orig: i.bestMove.slice(0, 2) as Square, dest: i.bestMove.slice(2, 4) as Square, brush: 'green' }] : []
  const solutionText = bestSan ? `Better was **${bestSan}**${i.bestPv.length > 1 ? ` (${lineSan(i.fenBefore, i.bestPv, 5)})` : ''}.` : undefined

  // ── Good moves ──
  switch (i.classification) {
    case 'book':
      return { motif: 'book', text: `Book move${i.openingName ? ` in the ${i.openingName}` : ''}: well-known opening theory.`, shapes: [] }
    case 'best':
      return { motif: 'best', text: `**${i.played.san}** is the engine’s top choice.`, shapes: [] }
    case 'excellent':
    case 'good':
      return {
        motif: 'good',
        text: i.classification === 'excellent' ? `Excellent — almost as strong as the engine’s choice.` : `A solid move; the position stays about the same.`,
        solutionText: bestSan && bestSan !== i.played.san ? `**${bestSan}** was a little more precise.` : undefined,
        shapes: [],
      }
  }

  // ── Missed opportunities ──
  if (i.classification === 'miss') {
    const mateIn = i.bestScore.mate
    if (mateIn !== undefined && mateIn > 0) {
      return { motif: 'missed-mate', text: `You had a forced checkmate here (mate in ${mateIn}). Can you find it?`, solutionText: `**${bestSan}** starts a forced mate: ${lineSan(i.fenBefore, i.bestPv, mateIn * 2 - 1)}.`, shapes: bestArrow }
    }
    const { chess } = playLine(i.fenBefore, i.bestPv, 4)
    const gain = materialOf(chess, mover) - materialOf(new Chess(i.fenBefore), mover) - (materialOf(chess, opp(mover)) - materialOf(new Chess(i.fenBefore), opp(mover)))
    return {
      motif: 'missed-win',
      text: gain >= 2 ? 'You missed a chance to win material here. Look for forcing moves: checks, captures, threats.' : 'You missed a chance to take a winning advantage here.',
      solutionText: gain >= 2 ? `You missed a chance to win material with **${bestSan}**.` : `**${bestSan}** would have given you a winning position.`,
      shapes: bestArrow,
    }
  }

  // ── Bad moves: explain the refutation ──
  const ref = playLine(fenAfter, i.refutation, 5)
  const refSan = ref.moves[0]?.san
  const first = ref.moves[0]

  if (i.playedScore.mate !== undefined && i.playedScore.mate <= 0) {
    const shelter = weakensShelter(i.fenBefore, i.played)
    const line = lineSan(fenAfter, i.refutation, Math.max(1, Math.abs(i.playedScore.mate) * 2))
    return {
      motif: shelter ? 'king-safety' : 'mate-allowed',
      text: shelter ? `This weakens your king’s shelter and allows a mating attack: ${line}.` : `This allows a forced checkmate: ${line}.`,
      solutionText,
      shapes: first ? [{ orig: first.from, dest: first.to, brush: 'red' }] : [],
    }
  }

  if (first) {
    const afterFirst = new Chess(fenAfter)
    afterFirst.move(first.san)
    // Hanging piece: the opponent's reply captures something that had no defender.
    if (first.captured) {
      const beforeCapture = new Chess(fenAfter)
      const defended = beforeCapture.attackers(first.to, mover).length > 0
      const victim = first.captured
      if (!defended && VALUE[victim] >= 1) {
        const justMoved = first.to === i.played.to
        return {
          motif: 'hanging',
          text: justMoved ? `Your ${lower(victim)} on ${first.to} can simply be taken: ${refSan}.` : `This leaves your ${lower(victim)} on ${first.to} undefended — ${refSan} wins it.`,
          solutionText,
          shapes: [{ orig: first.from, dest: first.to, brush: 'red' }, { orig: first.to, brush: 'yellow' }],
        }
      }
    }
    // Tactics within the first 3 plies of the refutation (opponent moves at index 0 and 2).
    const pos = new Chess(fenAfter)
    for (const [idx, m] of ref.moves.slice(0, 3).entries()) {
      const before = new Chess(pos.fen())
      pos.move(m.san)
      if (idx % 2 === 1) continue
      const san = m.san
      const targets = targetsOf(pos, m.to, mover)
      if (targets.length >= 2) {
        const [a, b] = targets.sort((x, y) => VALUE[y.type] - VALUE[x.type])
        return {
          motif: 'fork',
          text: `This allows ${san}, which forks your ${lower(a.type)} and ${lower(b.type)}.`,
          solutionText,
          shapes: [{ orig: m.from, dest: m.to, brush: 'red' }, ...targets.map((t) => ({ orig: m.to, dest: t.sq, brush: 'red' as Brush }))],
        }
      }
      const line = lineTactic(pos, m.to, mover)
      if (line) {
        return {
          motif: line.kind,
          text: line.kind === 'pin'
            ? `This allows ${san}, pinning your ${lower(line.frontType)} to your ${lower(line.backType)}.`
            : `This allows ${san}, a skewer: your ${lower(line.frontType)} must move and the ${lower(line.backType)} behind it falls.`,
          solutionText,
          shapes: [{ orig: m.from, dest: m.to, brush: 'red' }, { orig: m.to, dest: line.back, brush: 'red' }, { orig: line.front, brush: 'yellow' }],
        }
      }
      const disc = discovered(before, pos, m, mover)
      if (disc) {
        return {
          motif: 'discovered',
          text: `This allows ${san}, a discovered ${disc.type === 'k' ? 'check' : 'attack'}: the ${lower(pos.get(disc.by)!.type)} on ${disc.by} suddenly hits your ${lower(disc.type)}.`,
          solutionText,
          shapes: [{ orig: m.from, dest: m.to, brush: 'red' }, { orig: disc.by, dest: disc.target, brush: 'red' }],
        }
      }
    }
    // Generic material loss along the refutation.
    const start = new Chess(fenAfter)
    const delta = materialOf(ref.chess, mover) - materialOf(start, mover) - (materialOf(ref.chess, opp(mover)) - materialOf(start, opp(mover)))
    if (delta <= -2) {
      return {
        motif: 'material',
        text: `This allows ${lineSan(fenAfter, i.refutation, 4)}, and you lose material.`,
        solutionText,
        shapes: [{ orig: first.from, dest: first.to, brush: 'red' }],
      }
    }
    const checks = ref.moves.filter((m, k) => k % 2 === 0 && m.san.includes('+')).length
    if (weakensShelter(i.fenBefore, i.played) || checks >= 2) {
      const k = kingSquare(new Chess(fenAfter), mover)
      return {
        motif: 'king-safety',
        text: `This weakens your king’s shelter; ${refSan} starts an attack on your king.`,
        solutionText,
        shapes: [{ orig: first.from, dest: first.to, brush: 'red' }, ...(k ? [{ orig: k, brush: 'yellow' as Brush }] : [])],
      }
    }
    return {
      motif: 'positional',
      text: `After ${refSan} your position is noticeably worse. Compare candidate moves before committing.`,
      solutionText,
      shapes: [{ orig: first.from, dest: first.to, brush: 'red' }],
    }
  }
  return { motif: 'positional', text: 'This move gives away part of your advantage.', solutionText, shapes: [] }
}

export const pieceLabel = name
