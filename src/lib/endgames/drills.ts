import type { Color } from 'chess.js'

/**
 * Module E: endgame drills played against full-strength Stockfish.
 * Every start position was checked with Stockfish 19 (depth 20–22); see drills.test.ts.
 */
export interface EndgameDrill {
  id: string
  title: string
  tier: 1 | 2 | 3 | 4
  /** win: convert the position; draw: hold it. */
  goal: 'win' | 'draw'
  fen: string
  user: Color
  /** For win drills: what counts as done. 'mate' = checkmate; 'promote' = queen a pawn while still winning. */
  successOn?: 'mate' | 'promote'
  /** For draw drills: survive this many of your moves (or reach a drawn result sooner). */
  surviveMoves?: number
  /**
   * Strict condition. Win drills fail as soon as the eval (your side) drops below this (centipawns);
   * draw drills fail when it falls below `-failBelow`. Default 150.
   */
  failBelow?: number
  intro: string
  tips: string[]
}

export const DRILLS: EndgameDrill[] = [
  {
    id: 'kqk',
    title: 'Queen mate (K+Q vs K)',
    tier: 1,
    goal: 'win',
    fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1',
    user: 'w',
    successOn: 'mate',
    intro: 'Checkmate the lone king. Use the queen to shrink the box, then bring your king to help.',
    tips: ['Put the queen a knight’s move away from the king to restrict it.', 'Never leave the king with no legal moves unless it is check — that is stalemate!', 'Bring your king close before giving mate on the edge.'],
  },
  {
    id: 'krk',
    title: 'Rook mate (K+R vs K)',
    tier: 1,
    goal: 'win',
    fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
    user: 'w',
    successOn: 'mate',
    intro: 'Checkmate with king and rook. The rook cuts the king off; your king pushes it back.',
    tips: ['Use the rook to cut off a rank or file.', 'Walk your king opposite the enemy king, then check to push it back a line.', 'When the kings face each other on the edge, the rook check is mate.'],
  },
  {
    id: 'kp-key-square',
    title: 'Take the opposition',
    tier: 2,
    goal: 'win',
    fen: '8/8/8/3k4/8/8/3PK3/8 w - - 0 1',
    user: 'w',
    successOn: 'promote',
    intro: 'King and pawn against king. Only one move wins here: take the opposition and escort the pawn home.',
    tips: ['Opposition: kings on the same file with one square between them — the side NOT to move has it.', 'Lead with the king, not the pawn.', 'Pawn moves are spare tempi: save them for when you need to pass the move.'],
  },
  {
    id: 'kp-sixth',
    title: 'King on the sixth rank',
    tier: 2,
    goal: 'win',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    user: 'w',
    successOn: 'promote',
    intro: 'Your king stands in front of its pawn on the sixth rank — this is a win, but only two moves keep it.',
    tips: ['Keep your king in front of the pawn.', 'Step to the side to make room only when the enemy king must give way.', 'Watch out for stalemate when the pawn reaches the seventh rank.'],
  },
  {
    id: 'kp-defend',
    title: 'Defend with the opposition',
    tier: 2,
    goal: 'draw',
    fen: '8/8/3k4/8/3KP3/8/8/8 b - - 0 1',
    user: 'b',
    surviveMoves: 12,
    intro: 'You are the defender. Hold the draw against king and pawn — one wrong king step loses.',
    tips: ['Stay in front of the pawn.', 'When the enemy king advances, take the opposition: face it with one square between.', 'When pushed back, retreat straight back, not diagonally.'],
  },
  {
    id: 'pawn-breakthrough',
    title: 'Pawn race: the breakthrough',
    tier: 3,
    goal: 'win',
    fen: '8/ppp3k1/8/PPP5/8/8/8/6K1 w - - 0 1',
    user: 'w',
    successOn: 'promote',
    intro: 'Three pawns against three, kings far away. A sacrifice breaks through and wins the race.',
    tips: ['Count the moves each pawn needs to promote.', 'Sacrifice to deflect the defending pawns.', 'The middle pawn is the key.'],
  },
  {
    id: 'lucena',
    title: 'Lucena position (build a bridge)',
    tier: 3,
    goal: 'win',
    fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1',
    user: 'w',
    successOn: 'promote',
    intro: 'The most important rook endgame win. Get your king out from in front of the pawn and shield it from checks.',
    tips: ['First cut the enemy king off with a rook check on the file.', 'Bring your rook to the fourth rank.', 'Walk the king out; when the checks come, block with the rook — the “bridge”.'],
  },
  {
    id: 'philidor',
    title: 'Philidor defence',
    tier: 3,
    goal: 'draw',
    fen: '4k3/R7/8/3KP3/8/8/8/6r1 b - - 0 1',
    user: 'b',
    surviveMoves: 15,
    intro: 'Rook and pawn against rook. Hold the draw with the classic Philidor setup.',
    tips: ['Keep your rook on your third rank (here the 6th) to stop the king advancing.', 'When the pawn advances to that rank, swing the rook back and check from behind.', 'Keep your king on the pawn’s file in front of it.'],
  },
  {
    id: 'vancura',
    title: 'Vancura defence',
    tier: 4,
    goal: 'draw',
    fen: 'R7/6k1/P4r2/8/8/8/8/6K1 b - - 0 1',
    user: 'b',
    surviveMoves: 15,
    intro: 'Rook against rook and a-pawn. Attack the pawn from the side and keep it tied down.',
    tips: ['Keep your rook on the sixth rank, attacking the pawn sideways.', 'When the enemy king comes near, check it from behind.', 'Keep your king near g7/h7.'],
  },
  {
    id: 'kbn',
    title: 'Bishop and knight mate',
    tier: 4,
    goal: 'win',
    fen: '8/8/8/4k3/8/8/8/2B1KN2 w - - 0 1',
    user: 'w',
    successOn: 'mate',
    failBelow: 30,
    intro: 'The hardest basic mate: drive the king to a corner of your bishop’s colour. You have 50 moves.',
    tips: ['First push the king to the edge with all three pieces.', 'Mate only happens in a corner the bishop controls (here a dark corner: a1 or h8).', 'Use the “W manoeuvre” with the knight to chase the king along the edge.'],
  },
]

export const drillById = (id: string) => DRILLS.find((d) => d.id === id)
