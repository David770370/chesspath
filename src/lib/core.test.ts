import { describe, expect, it } from 'vitest'
import { addDays, dayKey, daysBetween } from './dates'
import { applySm2, newSm2State, qualityOf, reviewItem } from './srs/sm2'
import type { SRSItem } from './srs/types'
import { expectedScore, updateRating } from './rating/elo'
import { completeDay, emptyStreak, viewStreak } from './streak'
import { fromLichess, parseLichessCsv } from './puzzles/lichess'
import { buildDailyPlan, emptyProgress, sessionComplete, stepState } from './daily/plan'
import puzzles from '../data/puzzles.json'
import { Chess } from 'chess.js'
import { playUciLine } from './chess/logic'

const clean = { solved: true, firstTry: true, usedHint: false, ms: 5000 }
const failed = { solved: true, firstTry: false, usedHint: false, ms: 5000 }

describe('dates', () => {
  it('adds and diffs days across month/year/DST boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09')
    expect(daysBetween('2026-02-27', '2026-03-01')).toBe(2)
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})

describe('SM-2', () => {
  const card = () => ({ ...newSm2State('2026-01-01'), lastReviewed: undefined })
  it('grows 1d → 6d → interval × EF on clean solves', () => {
    let c = reviewItem(card(), clean, '2026-01-01')
    expect([c.repetitions, c.interval, c.nextReviewDate]).toEqual([1, 1, '2026-01-02'])
    c = reviewItem(c, clean, '2026-01-02')
    expect([c.repetitions, c.interval, c.nextReviewDate]).toEqual([2, 6, '2026-01-08'])
    c = reviewItem(c, clean, '2026-01-08')
    expect(c.repetitions).toBe(3)
    expect(c.interval).toBe(Math.round(6 * c.easeFactor))
    expect(c.easeFactor).toBeCloseTo(2.8)
  })
  it('resets on a failed attempt or a hint', () => {
    let c = reviewItem(reviewItem(card(), clean, '2026-01-01'), clean, '2026-01-02')
    c = reviewItem(c, failed, '2026-01-08')
    expect([c.repetitions, c.interval, c.nextReviewDate, c.lapses]).toEqual([0, 1, '2026-01-09', 1])
    const h = reviewItem(card(), { ...clean, usedHint: true }, '2026-01-01')
    expect([h.repetitions, h.interval]).toEqual([0, 1])
    expect(qualityOf({ ...clean, usedHint: true })).toBeLessThan(3)
  })
  it('never lets ease fall below 1.3', () => {
    let c = card()
    for (let i = 0; i < 20; i++) c = applySm2(c, 0, '2026-01-01')
    expect(c.easeFactor).toBe(1.3)
  })
})

describe('Elo puzzle rating', () => {
  it('gains on wins, loses on losses, more vs stronger puzzles', () => {
    expect(expectedScore(1000, 1000)).toBe(0.5)
    const win = updateRating({ rating: 1000, games: 0 }, 1000, true)
    expect(win.rating).toBe(1020)
    const loss = updateRating({ rating: 1000, games: 50 }, 1000, false)
    expect(loss.rating).toBe(990)
    expect(updateRating({ rating: 1000, games: 50 }, 1400, true).delta).toBeGreaterThan(win.delta / 2)
  })
})

describe('streak', () => {
  it('counts consecutive days and is idempotent per day', () => {
    let s = completeDay(emptyStreak(), '2026-01-01')
    s = completeDay(s, '2026-01-01')
    s = completeDay(s, '2026-01-02')
    expect(s.current).toBe(2)
    expect(viewStreak(s, '2026-01-02').status).toBe('done-today')
    expect(viewStreak(s, '2026-01-03').status).toBe('pending')
    expect(viewStreak(s, '2026-01-05')).toEqual({ current: 0, status: 'broken', missed: 2 })
  })
  it('earns a freeze every 7 days and spends it to bridge a missed day', () => {
    let s = emptyStreak()
    for (let d = 1; d <= 7; d++) s = completeDay(s, `2026-01-0${d}`)
    expect(s.current).toBe(7)
    expect(s.freezes).toBe(1)
    expect(viewStreak(s, '2026-01-09').status).toBe('frozen')
    const after = completeDay(s, '2026-01-09') // missed the 8th
    expect(after).toMatchObject({ current: 8, freezes: 0, usedFreezes: 1, frozenDays: ['2026-01-08'] })
    const broken = completeDay(after, '2026-01-12')
    expect(broken.current).toBe(1)
    expect(broken.best).toBe(8)
  })
})

describe('Lichess puzzles', () => {
  it('normalizes a row so the solver is to move', () => {
    const p = fromLichess(puzzles[0])
    expect(new Chess(p.setupFen).turn()).not.toBe(new Chess(p.fen).turn())
    expect(p.solutionMoves.length % 2).toBe(1) // user, opp, …, user
  })
  it('every bundled puzzle replays legally and has a full Lichess-schema row', () => {
    expect(puzzles.length).toBeGreaterThanOrEqual(50)
    for (const row of puzzles) {
      const p = fromLichess(row)
      expect(() => playUciLine(p.fen, p.solutionMoves), row.PuzzleId).not.toThrow()
      expect(row.Rating).toBeGreaterThan(0)
      expect(p.themes.length).toBeGreaterThan(0)
    }
    expect(new Set(puzzles.map((p) => p.PuzzleId)).size).toBe(puzzles.length)
  })
  it('mate-tagged puzzles end in checkmate', () => {
    for (const row of puzzles.filter((r) => r.Themes.includes('mate'))) {
      const p = fromLichess(row)
      const c = new Chess(p.fen)
      playUciLine(p.fen, p.solutionMoves).forEach((m) => c.move(m.san))
      expect(c.isCheckmate(), row.PuzzleId).toBe(true)
    }
  })
  it('parses the Lichess CSV format', () => {
    const rows = parseLichessCsv('PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl\nabc,8/8/8/8/8/8/8/K6k w - - 0 1,a1a2 h1h2,1500,75,90,100,endgame short,https://x')
    expect(rows[0]).toMatchObject({ PuzzleId: 'abc', Rating: 1500, Themes: 'endgame short' })
  })
})

describe('daily plan', () => {
  const item = (id: string, over: Partial<SRSItem>): SRSItem => ({
    id, category: 'tactic', fen: '', solutionMoves: [], themeTags: [], rating: 1000, easeFactor: 2.5, interval: 1, repetitions: 1,
    nextReviewDate: '2026-01-10', lapses: 0, createdAt: '2026-01-01', source: { kind: 'puzzle', ref: id }, ...over,
  })
  it('takes the 10 most overdue cards and tops up with new puzzles', () => {
    const items = Array.from({ length: 14 }, (_, i) => item(`t${i}`, { nextReviewDate: `2026-01-${String(10 - (i % 5)).padStart(2, '0')}` }))
    items.push(item('future', { nextReviewDate: '2026-02-01' }))
    const plan = buildDailyPlan({ today: '2026-01-10', items, newPuzzleIds: ['n1', 'n2'], woodpecker: null, lesson: null })
    expect(plan.reviews).toHaveLength(10)
    expect(plan.reviews).not.toContain('future')
    expect(plan.introduced).toEqual([])
    expect(items.find((i) => i.id === plan.reviews[0])!.nextReviewDate).toBe('2026-01-06')
    const light = buildDailyPlan({ today: '2026-01-10', items: items.slice(0, 3), newPuzzleIds: Array.from({ length: 20 }, (_, i) => `n${i}`), woodpecker: null, lesson: null })
    expect(light.reviews).toHaveLength(10)
    expect(light.introduced).toHaveLength(7)
    expect(light.reviews).toContain('puzzle:n0')
  })
  it('a missed week does not grow the session (no schedule bloat)', () => {
    const items = Array.from({ length: 60 }, (_, i) => item(`t${i}`, { nextReviewDate: '2026-01-03' }))
    const plan = buildDailyPlan({ today: '2026-01-10', items, newPuzzleIds: ['n'], woodpecker: null, lesson: null })
    expect(plan.reviews).toHaveLength(10)
  })
  it('builds the blunder warm-up from user_blunder cards, newest first', () => {
    const items = [
      item('b1', { category: 'user_blunder', createdAt: '2026-01-05', nextReviewDate: '2026-01-06' }),
      item('b2', { category: 'user_blunder', createdAt: '2026-01-09', nextReviewDate: '2026-01-09' }),
      item('b3', { category: 'user_blunder', createdAt: '2026-01-09', nextReviewDate: '2026-01-15' }),
    ]
    const plan = buildDailyPlan({ today: '2026-01-10', items, newPuzzleIds: [], woodpecker: null, lesson: null })
    expect(plan.warmup).toEqual(['b2', 'b1', 'b3'])
    expect(plan.reviews).toEqual([])
  })
  it('tracks step completion; empty steps count as complete', () => {
    const plan = buildDailyPlan({
      today: '2026-01-10', items: [item('t', {})], newPuzzleIds: [],
      woodpecker: { setId: 'w', cycle: 1, index: 40, size: 50 }, lesson: { lessonId: 'l1', review: false },
    })
    expect(plan.sprint).toEqual({ setId: 'w', cycle: 1, startIndex: 40, count: 10 })
    const p = emptyProgress()
    expect(stepState(plan, p, 'warmup')).toMatchObject({ empty: true, complete: true })
    expect(sessionComplete(plan, p)).toBe(false)
    p.reviewsDone.push('t'); p.sprintDone = 10; p.lessonDone = true
    expect(sessionComplete(plan, p)).toBe(true)
  })
})
