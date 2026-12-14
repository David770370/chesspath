import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import {
  activeWoodpeckerSet, addPuzzleToDeck, completeLesson, createWoodpeckerSet, cycleTargetMs, ensureSeeded, getOrCreateSession,
  getProfile, nextTrainerPuzzle, recordRatedAttempt, recordSessionAttempt, recordSessionLesson, recordSprintSolve, recordWoodpeckerSolve, nextDrillId, recordDrillResult, recordSessionDrill,
} from './repo'
import puzzles from '../data/puzzles.json'
import { stepState } from '../lib/daily/plan'

const clean = { solved: true, firstTry: true, usedHint: false, ms: 4000 }
const miss = { solved: true, firstTry: false, usedHint: false, ms: 9000 }

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('seeding', () => {
  it('loads the puzzle catalog and a default profile once', async () => {
    const p = await ensureSeeded()
    expect(await db.puzzles.count()).toBe(puzzles.length)
    expect(p.puzzleRating.rating).toBe(800)
    await ensureSeeded()
    expect(await db.puzzles.count()).toBe(puzzles.length)
  })
})

describe('rated trainer', () => {
  it('updates rating and adds misses to the SRS deck', async () => {
    await ensureSeeded()
    const p = (await nextTrainerPuzzle(800))!
    const res = await recordRatedAttempt(p.id, miss, '2026-01-01')
    expect(res.delta).toBeLessThan(0)
    expect(res.addedToDeck).toBe(true)
    const card = await db.srsItems.get(`puzzle:${p.id}`)
    expect(card?.nextReviewDate).toBe('2026-01-02')
    const win = await recordRatedAttempt(p.id, clean, '2026-01-01')
    expect(win.delta).toBeGreaterThan(0)
    expect((await getProfile()).puzzleRating.games).toBe(2)
  })
  it('avoids repeating recently attempted puzzles', async () => {
    await ensureSeeded()
    const first = (await nextTrainerPuzzle(1200))!
    await recordRatedAttempt(first.id, clean)
    for (let i = 0; i < 10; i++) expect((await nextTrainerPuzzle(1200))!.id).not.toBe(first.id)
  })
})

describe('Woodpecker', () => {
  it('replays the exact same puzzles each cycle with a halving target', async () => {
    await ensureSeeded()
    const set = await createWoodpeckerSet({ rating: 1200, size: 3 })
    expect(set.puzzleIds).toHaveLength(3)
    let r
    for (let i = 0; i < 3; i++) r = await recordWoodpeckerSolve(set.id, 10_000, i === 0 ? 1 : 0)
    expect(r!.cycleFinished).toBe(true)
    const after = (await activeWoodpeckerSet())!
    expect(after.currentCycle).toBe(2)
    expect(after.puzzleIds).toEqual(set.puzzleIds)
    expect(after.cycles[0]).toMatchObject({ elapsedMs: 30_000, mistakes: 1, index: 3 })
    expect(cycleTargetMs(after, 2)).toBe(15_000)
    for (let c = 2; c <= 4; c++) for (let i = 0; i < 3; i++) r = await recordWoodpeckerSolve(set.id, 1000, 0)
    expect(r!.setFinished).toBe(true)
    expect(await activeWoodpeckerSet()).toBeUndefined()
  })
  it('creating a new set archives the old one', async () => {
    await ensureSeeded()
    const a = await createWoodpeckerSet({ rating: 900 })
    expect(a.puzzleIds).toHaveLength(50)
    const ratings = a.puzzleIds.map((id) => puzzles.find((p) => p.PuzzleId === id)!.Rating)
    expect(Math.max(...ratings.map((r) => Math.abs(r - 900)))).toBeLessThanOrEqual(600)
    const b = await createWoodpeckerSet({ rating: 1500 })
    expect((await activeWoodpeckerSet())!.id).toBe(b.id)
    expect((await db.woodpeckerSets.get(a.id))!.status).toBe('archived')
  })
})

describe('daily session', () => {
  it('builds a stable session per day with 10 reviews, a sprint and a lesson', async () => {
    const s = await getOrCreateSession('2026-01-01')
    expect(s.plan.reviews).toHaveLength(10)
    expect(s.plan.introduced).toHaveLength(10)
    expect(s.plan.warmup).toEqual([])
    expect(s.plan.sprint).toMatchObject({ count: 15, startIndex: 0 })
    expect(s.plan.lesson).toEqual({ lessonId: 'opening-principles', review: false })
    expect(await db.srsItems.count()).toBe(10)
    const again = await getOrCreateSession('2026-01-01')
    expect(again.createdAt).toBe(s.createdAt)
  })

  it('grades a card once, re-queues it until solved, and completes the day → streak', async () => {
    const date = '2026-01-01'
    const s = await getOrCreateSession(date)
    const [first, ...rest] = s.plan.reviews
    // fail first, then solve on retry: graded once (lapse), counted done after the retry
    let row = await recordSessionAttempt(date, 'reviews', first, miss)
    expect(row.progress.reviewsDone).not.toContain(first)
    row = await recordSessionAttempt(date, 'reviews', first, clean)
    expect(row.progress.reviewsDone).toContain(first)
    const card = (await db.srsItems.get(first))!
    expect([card.repetitions, card.lapses, card.nextReviewDate]).toEqual([0, 1, '2026-01-02'])
    for (const id of rest) await recordSessionAttempt(date, 'reviews', id, clean)
    expect((await db.srsItems.get(rest[0]))!.nextReviewDate).toBe('2026-01-02')

    for (let i = 0; i < 15; i++) await recordSprintSolve(date, s.plan.sprint!.setId, 3000, 0)
    expect((await activeWoodpeckerSet())!.cycles[0].index).toBe(15)

    const done = await recordSessionLesson(date, 'opening-principles')
    expect(done.completedAt).toBeDefined()
    expect(done.streakEvent).toMatchObject({ current: 1 })
    expect((await getProfile()).streak.current).toBe(1)
    // lesson exercises became SRS cards due tomorrow
    expect(await db.srsItems.where('source.ref').equals('opening-principles').count()).toBe(3)
  })

  it('a missed week pauses rather than piles up: next session is still 10 reviews', async () => {
    const s1 = await getOrCreateSession('2026-01-01')
    for (const id of s1.plan.reviews) await recordSessionAttempt('2026-01-01', 'reviews', id, clean)
    for (const id of s1.plan.reviews.slice(0, 5)) await addPuzzleToDeck(id.replace('puzzle:', ''))
    await completeLesson('opening-principles', '2026-01-01')
    const s2 = await getOrCreateSession('2026-01-09')
    expect(s2.plan.reviews).toHaveLength(10)
    // overdue cards (due Jan 2) come before brand-new ones
    const due = await db.srsItems.bulkGet(s2.plan.reviews.slice(0, 10))
    expect(due.filter((c) => c && c.createdAt === '2026-01-01').length).toBeGreaterThanOrEqual(10)
    expect(s2.plan.lesson?.lessonId).toBe('hanging-pieces')
  })

  it('step 4 alternates lesson → endgame drill, and drills track progress', async () => {
    const d1 = '2026-02-01'
    const s1 = await getOrCreateSession(d1)
    expect(s1.plan.lesson?.lessonId).toBe('opening-principles')
    expect(s1.plan.drill).toBeNull()
    await recordSessionLesson(d1, 'opening-principles')
    const s2 = await getOrCreateSession('2026-02-02')
    expect(s2.plan.lesson).toBeNull()
    expect(s2.plan.drill).toBe('kqk')
    expect(stepState(s2.plan, s2.progress, 'lesson')).toMatchObject({ total: 1, complete: false })
    await recordDrillResult('kqk', false)
    expect(await nextDrillId()).toBe('kqk') // not yet solved
    await recordDrillResult('kqk', true)
    expect(await nextDrillId()).toBe('krk')
    const after = await recordSessionDrill('2026-02-02', 'kqk')
    expect(after.progress.lessonDone).toBe(true)
    expect(await db.drillProgress.get('kqk')).toMatchObject({ attempts: 2, successes: 1, lastResult: 'success' })
    // the day after a drill is a lesson day again
    const s3 = await getOrCreateSession('2026-02-03')
    expect(s3.plan.lesson?.lessonId).toBe('hanging-pieces')
  })
})
