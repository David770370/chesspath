import { daysBetween, type DayKey } from '../dates'
import type { SRSItem } from '../srs/types'

/**
 * Dynamic Daily Queue. Built fresh the first time the app is opened on a given day,
 * from whatever is due *now*. Missed days never shift a calendar: overdue cards simply
 * wait (most-overdue first) and the daily review cap keeps the session the same size.
 */
export const WARMUP_MIN = 3
export const WARMUP_MAX = 5
export const REVIEW_COUNT = 10
export const SPRINT_COUNT = 15

export interface DailyPlan {
  date: DayKey
  /** Step 1: SRS ids of user_blunder cards. Empty until games are analysed (Milestone 3). */
  warmup: string[]
  /** Step 2: SRS ids due today (includes any brand-new cards introduced to fill the quota). */
  reviews: string[]
  /** Catalog puzzle ids that were turned into new SRS cards to fill `reviews`. */
  introduced: string[]
  /** Step 3: a slice of the active Woodpecker set. */
  sprint: { setId: string; cycle: number; startIndex: number; count: number } | null
  /** Step 4: next lesson in the curriculum (null when everything available is done)… */
  lesson: { lessonId: string; review: boolean } | null
  /** …or, on alternate days, an endgame drill (Milestone 3). */
  drill?: string | null
}

export interface PlanInputs {
  today: DayKey
  /** Every SRS card (the builder filters by due date). */
  items: SRSItem[]
  /** Catalog puzzle ids not yet in the SRS deck, best candidates first. */
  newPuzzleIds: string[]
  woodpecker: { setId: string; cycle: number; index: number; size: number } | null
  lesson: { lessonId: string; review: boolean } | null
  drill?: string | null
}

const overdueFirst = (a: SRSItem, b: SRSItem) =>
  a.nextReviewDate.localeCompare(b.nextReviewDate) || a.easeFactor - b.easeFactor || a.id.localeCompare(b.id)

export function buildDailyPlan(input: PlanInputs): DailyPlan {
  const { today, items } = input
  const due = items.filter((i) => i.nextReviewDate <= today)

  // Step 1 — blunder warm-up: due blunder cards, newest mistakes first; top up with very recent ones.
  const blunders = items.filter((i) => i.category === 'user_blunder')
  const dueBlunders = due.filter((i) => i.category === 'user_blunder').sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const warmup = dueBlunders.slice(0, WARMUP_MAX).map((i) => i.id)
  if (warmup.length < WARMUP_MIN) {
    const recent = blunders
      .filter((i) => !warmup.includes(i.id) && daysBetween(i.createdAt, today) <= 3)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    for (const i of recent) if (warmup.length < WARMUP_MIN) warmup.push(i.id)
  }

  // Step 2 — SRS reviews: most overdue first, capped; fill with new catalog puzzles if light.
  const reviews = due
    .filter((i) => i.category !== 'user_blunder')
    .sort(overdueFirst)
    .slice(0, REVIEW_COUNT)
    .map((i) => i.id)
  const introduced = input.newPuzzleIds.slice(0, Math.max(0, REVIEW_COUNT - reviews.length))

  // Step 3 — Woodpecker sprint continues wherever the active set's current cycle is.
  const wp = input.woodpecker
  const sprint = wp
    ? { setId: wp.setId, cycle: wp.cycle, startIndex: wp.index, count: Math.min(SPRINT_COUNT, Math.max(0, wp.size - wp.index)) || Math.min(SPRINT_COUNT, wp.size) }
    : null

  return { date: today, warmup, reviews: [...reviews, ...introduced.map((id) => `puzzle:${id}`)], introduced, sprint, lesson: input.lesson, drill: input.drill ?? null }
}

export type StepKey = 'warmup' | 'reviews' | 'sprint' | 'lesson'

export interface SessionProgress {
  /** Cards already graded by SM-2 this session (re-queued retries don't grade twice). */
  graded: string[]
  warmupDone: string[]
  reviewsDone: string[]
  sprintDone: number
  lessonDone: boolean
}

export const emptyProgress = (): SessionProgress => ({ graded: [], warmupDone: [], reviewsDone: [], sprintDone: 0, lessonDone: false })

export function stepState(plan: DailyPlan, p: SessionProgress, step: StepKey): { done: number; total: number; complete: boolean; empty: boolean } {
  switch (step) {
    case 'warmup': {
      const total = plan.warmup.length
      const done = p.warmupDone.filter((id) => plan.warmup.includes(id)).length
      return { done, total, complete: done >= total, empty: total === 0 }
    }
    case 'reviews': {
      const total = plan.reviews.length
      const done = p.reviewsDone.filter((id) => plan.reviews.includes(id)).length
      return { done, total, complete: done >= total, empty: total === 0 }
    }
    case 'sprint': {
      const total = plan.sprint?.count ?? 0
      return { done: Math.min(p.sprintDone, total), total, complete: p.sprintDone >= total, empty: total === 0 }
    }
    case 'lesson': {
      const has = Boolean(plan.lesson || plan.drill)
      return { done: p.lessonDone ? 1 : 0, total: has ? 1 : 0, complete: p.lessonDone || !has, empty: !has }
    }
  }
}

export const STEPS: StepKey[] = ['warmup', 'reviews', 'sprint', 'lesson']

export const sessionComplete = (plan: DailyPlan, p: SessionProgress) => STEPS.every((s) => stepState(plan, p, s).complete)
