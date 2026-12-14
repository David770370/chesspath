import { addDays, type DayKey } from '../dates'
import type { ReviewResult, SRSItem } from './types'

export const DEFAULT_EASE = 2.5
export const MIN_EASE = 1.3

/**
 * Map an attempt to an SM-2 quality grade (0–5).
 * Spec: clean first-try solve → pass; any wrong move or a hint → fail (reset).
 */
export function qualityOf(r: ReviewResult): number {
  if (!r.solved || !r.firstTry) return 1
  if (r.usedHint) return 2
  return r.ms > 60_000 ? 4 : 5 // a slow-but-correct solve grows ease a little less
}

export const isPass = (q: number) => q >= 3

type Sm2State = Pick<SRSItem, 'easeFactor' | 'interval' | 'repetitions' | 'nextReviewDate' | 'lapses' | 'lastReviewed'>

/**
 * Classic SM-2:
 *  pass  → repetitions+1; interval 1d → 6d → round(interval × EF)
 *  fail  → repetitions = 0, interval = 1 (the session also re-queues the card until solved)
 *  EF'   = EF + (0.1 − (5−q)(0.08 + (5−q)·0.02)), floored at 1.3
 */
export function applySm2<T extends Sm2State>(item: T, quality: number, today: DayKey): T {
  const q = Math.max(0, Math.min(5, quality))
  const ease = Math.max(MIN_EASE, item.easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))
  if (!isPass(q)) {
    return { ...item, easeFactor: ease, repetitions: 0, interval: 1, lapses: item.lapses + 1, lastReviewed: today, nextReviewDate: addDays(today, 1) }
  }
  const repetitions = item.repetitions + 1
  const interval = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(item.interval * ease)
  return { ...item, easeFactor: ease, repetitions, interval, lastReviewed: today, nextReviewDate: addDays(today, interval) }
}

export function reviewItem<T extends Sm2State>(item: T, result: ReviewResult, today: DayKey): T {
  return applySm2(item, qualityOf(result), today)
}

/** Fresh SM-2 fields for a new card, due `dueInDays` from today (0 = today). */
export function newSm2State(today: DayKey, dueInDays = 0): Omit<Sm2State, 'lastReviewed'> {
  return { easeFactor: DEFAULT_EASE, interval: 0, repetitions: 0, lapses: 0, nextReviewDate: addDays(today, dueInDays) }
}
