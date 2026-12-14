import { daysBetween, type DayKey } from './dates'

/**
 * Daily-session streak with Streak Freezes.
 * - Completing ≥1 Daily Session on a day extends the streak.
 * - Every 7th consecutive day earns a freeze (max MAX_FREEZES).
 * - Missed days are bridged by spending one freeze each; otherwise the streak restarts.
 * Nothing is "scheduled": we only look at the last completed day.
 */
export interface StreakState {
  current: number
  best: number
  lastCompleted?: DayKey
  freezes: number
  /** Days covered by a freeze (for the UI calendar). */
  frozenDays: DayKey[]
}

export const MAX_FREEZES = 2
export const FREEZE_EVERY = 7

export const emptyStreak = (): StreakState => ({ current: 0, best: 0, freezes: 0, frozenDays: [] })

function missedDays(last: DayKey, day: DayKey): DayKey[] {
  const gap = daysBetween(last, day)
  const out: DayKey[] = []
  for (let i = 1; i < gap; i++) {
    const [y, m, d] = last.split('-').map(Number)
    const t = new Date(Date.UTC(y, m - 1, d + i))
    out.push(t.toISOString().slice(0, 10))
  }
  return out
}

/** Record a completed session on `day`. Idempotent for the same day. */
export function completeDay(s: StreakState, day: DayKey): StreakState & { earnedFreeze: boolean; usedFreezes: number } {
  if (s.lastCompleted === day) return { ...s, earnedFreeze: false, usedFreezes: 0 }
  if (s.lastCompleted && daysBetween(s.lastCompleted, day) < 0) return { ...s, earnedFreeze: false, usedFreezes: 0 }
  let current: number
  let freezes = s.freezes
  let frozenDays = s.frozenDays
  let usedFreezes = 0
  if (!s.lastCompleted) current = 1
  else {
    const missed = missedDays(s.lastCompleted, day)
    if (missed.length === 0) current = s.current + 1
    else if (missed.length <= freezes) {
      usedFreezes = missed.length
      freezes -= missed.length
      frozenDays = [...frozenDays, ...missed].slice(-30)
      current = s.current + 1
    } else current = 1
  }
  const earnedFreeze = current % FREEZE_EVERY === 0 && freezes < MAX_FREEZES
  if (earnedFreeze) freezes += 1
  return { current, best: Math.max(s.best, current), lastCompleted: day, freezes, frozenDays, earnedFreeze, usedFreezes }
}

export type StreakView = { current: number; status: 'done-today' | 'pending' | 'frozen' | 'broken' | 'none'; missed: number }

/** What to show on `today` before/after today's session, without mutating state. */
export function viewStreak(s: StreakState, today: DayKey): StreakView {
  if (!s.lastCompleted) return { current: 0, status: 'none', missed: 0 }
  const gap = daysBetween(s.lastCompleted, today)
  if (gap <= 0) return { current: s.current, status: 'done-today', missed: 0 }
  const missed = gap - 1
  if (missed === 0) return { current: s.current, status: 'pending', missed }
  if (missed <= s.freezes) return { current: s.current, status: 'frozen', missed }
  return { current: 0, status: 'broken', missed }
}
