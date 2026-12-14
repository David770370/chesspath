/**
 * Maia-3 (CSSLab, GPLv3) input/output encoding. Pure functions shared by the Web Worker and tests.
 *
 * Inputs:  tokens [B, 64, 12] (one-hot pieces P N B R Q K p n b r q k, square = rank*8+file, a1 = 0),
 *          elo_self [B], elo_oppo [B] (raw Elo floats).
 * Outputs: logits_move [B, 4352], logits_value [B, 3] (loss/draw/win for the side to move).
 * The board is always seen from White's side: when Black is to move the position is mirrored
 * (ranks flipped, colours swapped) and the chosen move is mirrored back.
 */
import { Chess } from 'chess.js'

export const MAIA_MOVES = 4352
const PIECES = 'PNBRQKpnbrqk'
const PROMO = 'qrbn'

const sqIndex = (s: string) => s.charCodeAt(0) - 97 + (Number(s[1]) - 1) * 8
const sqName = (i: number) => String.fromCharCode(97 + (i % 8)) + (Math.floor(i / 8) + 1)
const mirrorSq = (s: string) => s[0] + (9 - Number(s[1]))
export const mirrorMove = (uci: string) => mirrorSq(uci.slice(0, 2)) + mirrorSq(uci.slice(2, 4)) + uci.slice(4)

/** Index of a (White-perspective) UCI move in the 4352-move vocabulary. */
export function moveIndex(uci: string): number {
  const from = sqIndex(uci.slice(0, 2))
  const to = sqIndex(uci.slice(2, 4))
  if (uci.length === 5) return 4096 + ((from % 8) * 8 + (to % 8)) * 4 + PROMO.indexOf(uci[4])
  return from * 64 + to
}

/** Inverse of moveIndex. */
export function indexMove(i: number): string {
  if (i < 4096) return sqName(Math.floor(i / 64)) + sqName(i % 64)
  const k = i - 4096
  const pair = Math.floor(k / 4)
  return `${String.fromCharCode(97 + Math.floor(pair / 8))}7${String.fromCharCode(97 + (pair % 8))}8${PROMO[k % 4]}`
}

/** Mirror a FEN's board (flip ranks, swap colours). Only the placement matters for the tokens. */
function mirroredPlacement(placement: string): string {
  return placement
    .split('/')
    .reverse()
    .map((r) => [...r].map((c) => (/[a-z]/.test(c) ? c.toUpperCase() : /[A-Z]/.test(c) ? c.toLowerCase() : c)).join(''))
    .join('/')
}

export interface MaiaInput {
  tokens: Float32Array
  /** Legal moves in the model's (possibly mirrored) frame, with their real UCI. */
  legal: { index: number; uci: string }[]
  black: boolean
}

export function encode(fen: string): MaiaInput {
  const chess = new Chess(fen)
  const black = chess.turn() === 'b'
  const placement = black ? mirroredPlacement(fen.split(' ')[0]) : fen.split(' ')[0]
  const tokens = new Float32Array(64 * 12)
  placement.split('/').forEach((row, r) => {
    const rank = 7 - r
    let file = 0
    for (const c of row) {
      const n = Number(c)
      if (n) file += n
      else {
        tokens[(rank * 8 + file) * 12 + PIECES.indexOf(c)] = 1
        file++
      }
    }
  })
  const legal = chess.moves({ verbose: true }).map((m) => {
    const uci = m.from + m.to + (m.promotion ?? '')
    return { index: moveIndex(black ? mirrorMove(uci) : uci), uci }
  })
  return { tokens, legal, black }
}

export interface MaiaPrediction {
  /** Real-board UCI → probability, legal moves only, sorted high → low. */
  policy: { uci: string; p: number }[]
  /** Expected score for the side to move (win + ½ draw). */
  value: number
}

export function decode(input: MaiaInput, logitsMove: ArrayLike<number>, logitsValue: ArrayLike<number>): MaiaPrediction {
  const ls = input.legal.map((l) => logitsMove[l.index])
  const max = Math.max(...ls)
  const ex = ls.map((l) => Math.exp(l - max))
  const sum = ex.reduce((a, b) => a + b, 0)
  const policy = input.legal.map((l, i) => ({ uci: l.uci, p: ex[i] / sum })).sort((a, b) => b.p - a.p)
  const vm = Math.max(logitsValue[0], logitsValue[1], logitsValue[2])
  const [eL, eD, eW] = [0, 1, 2].map((i) => Math.exp(logitsValue[i] - vm))
  return { policy, value: (eW + 0.5 * eD) / (eL + eD + eW) }
}

/**
 * Pick a move like a human of that rating would: sample from Maia's policy.
 * `temperature` < 1 sharpens (more "typical" moves); moves below `floor` probability are ignored
 * so the bot never plays a 0.1 % fluke.
 */
export function sampleMove(policy: MaiaPrediction['policy'], rand = Math.random, temperature = 1, floor = 0.02): string {
  const cands = policy.filter((m, i) => i === 0 || m.p >= floor)
  const w = cands.map((m) => Math.pow(m.p, 1 / temperature))
  const total = w.reduce((a, b) => a + b, 0)
  let r = rand() * total
  for (const [i, m] of cands.entries()) {
    r -= w[i]
    if (r <= 0) return m.uci
  }
  return cands[0].uci
}
