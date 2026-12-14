/**
 * Calendar-day helpers. Days are local-time `YYYY-MM-DD` strings: they sort lexically,
 * store cleanly in IndexedDB/Postgres, and avoid timezone drift for "due today".
 */
export type DayKey = string

export function dayKey(d: Date = new Date()): DayKey {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function toUtc(k: DayKey): number {
  const [y, m, d] = k.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export function addDays(k: DayKey, n: number): DayKey {
  const t = new Date(toUtc(k) + n * 86_400_000)
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}

/** Whole days from `a` to `b` (positive if b is later). */
export function daysBetween(a: DayKey, b: DayKey): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000)
}
