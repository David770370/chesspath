import type { Move } from 'chess.js'

export type OpeningBook = Record<string, [eco: string, name: string]>

export interface OpeningInfo {
  eco: string
  name: string
  /** Number of plies (from the start) that stayed in known theory. */
  bookPlies: number
  /** 0-based ply index of the first move that left theory, or null if the game never left it. */
  leftBookAt: number | null
}

export const epd = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

/** Loaded lazily: the book is ~60 KB gzipped and only Game Review needs it. */
let cached: Promise<OpeningBook> | null = null
export function loadOpeningBook(): Promise<OpeningBook> {
  cached ??= import('../../data/openings.json').then((m) => m.default as unknown as OpeningBook)
  return cached
}

/**
 * Walk the game while each position is in the book (transpositions included).
 * Only standard-start games can be "in book".
 */
export function identifyOpening(startFen: string, moves: Move[], book: OpeningBook): OpeningInfo | null {
  if (epd(startFen) !== 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -') return null
  let found: [string, string] | null = null
  let bookPlies = 0
  for (const m of moves) {
    const hit = book[epd(m.after)]
    if (!hit) break
    found = hit
    bookPlies++
  }
  if (!found) return null
  return { eco: found[0], name: found[1], bookPlies, leftBookAt: bookPlies < moves.length ? bookPlies : null }
}
