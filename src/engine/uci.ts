/** UCI protocol helpers (pure). Scores are from the side-to-move's point of view, as UCI reports them. */
export type Score = { cp: number; mate?: undefined } | { mate: number; cp?: undefined }

export interface PvLine {
  multipv: number
  depth: number
  score: Score
  /** UCI moves */
  pv: string[]
}

export interface AnalysisResult {
  fen: string
  depth: number
  /** Sorted by multipv (best first). Empty for terminal positions. */
  lines: PvLine[]
  bestmove: string | null
}

const INFO_RE = /^info .*?\bdepth (\d+)\b.*?\bscore (cp|mate) (-?\d+)(?: (upperbound|lowerbound))?.*?\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]? ?)+)$/

export function parseInfo(line: string): PvLine | null {
  const m = INFO_RE.exec(line.trim())
  if (!m || m[4]) return null // ignore bound-only updates
  const mpv = /\bmultipv (\d+)/.exec(line)
  const value = Number(m[3])
  return {
    multipv: mpv ? Number(mpv[1]) : 1,
    depth: Number(m[1]),
    score: m[2] === 'mate' ? { mate: value } : { cp: value },
    pv: m[5].trim().split(/\s+/),
  }
}

export function parseBestmove(line: string): string | null | undefined {
  const m = /^bestmove (\S+)/.exec(line.trim())
  if (!m) return undefined
  return m[1] === '(none)' ? null : m[1]
}

/** Negate a score (switch point of view). */
export const flip = (s: Score): Score => (s.mate !== undefined ? { mate: -s.mate } : { cp: -s.cp })
