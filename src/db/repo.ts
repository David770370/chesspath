/**
 * Data access + domain operations over IndexedDB. UI code calls these; they keep SRS,
 * rating, Woodpecker and streak state consistent inside Dexie transactions.
 */
import { db, type AttemptRow, type DailySessionRow, type ProfileRow, type WoodpeckerSetRow } from './db'
import puzzleRows from '../data/puzzles.json'
import { LESSONS } from '../data/lessons'
import { DRILLS } from '../lib/endgames/drills'
import { fromLichess, type Puzzle } from '../lib/puzzles/lichess'
import { dayKey, type DayKey } from '../lib/dates'
import { newSm2State, reviewItem } from '../lib/srs/sm2'
import type { ReviewResult, SRSCategory, SRSItem } from '../lib/srs/types'
import { START_RATING, updateRating } from '../lib/rating/elo'
import { completeDay, emptyStreak } from '../lib/streak'
import { buildDailyPlan, emptyProgress, sessionComplete, type StepKey } from '../lib/daily/plan'

/** Bump when bundled puzzle data changes so existing installs re-seed the catalog. */
export const DATA_VERSION = 1
export const WOODPECKER_SIZE = 50
export const WOODPECKER_CYCLES = 4

export const puzzleSrsId = (puzzleId: string) => `puzzle:${puzzleId}`

// ───────────────────────── bootstrap ─────────────────────────

export async function ensureSeeded(): Promise<ProfileRow> {
  return db.transaction('rw', db.puzzles, db.profile, async () => {
    let profile = await db.profile.get('me')
    if (!profile || profile.dataVersion !== DATA_VERSION || (await db.puzzles.count()) === 0) {
      await db.puzzles.bulkPut(puzzleRows.map(fromLichess))
      profile = {
        id: 'me',
        puzzleRating: profile?.puzzleRating ?? { rating: START_RATING, games: 0 },
        streak: profile?.streak ?? emptyStreak(),
        createdAt: profile?.createdAt ?? Date.now(),
        dataVersion: DATA_VERSION,
      }
      await db.profile.put(profile)
    }
    return profile
  })
}

export async function getProfile(): Promise<ProfileRow> {
  return (await db.profile.get('me')) ?? ensureSeeded()
}

// ───────────────────────── SRS cards ─────────────────────────

export function srsFromPuzzle(p: Puzzle, today: DayKey, dueInDays = 0): SRSItem {
  const phase = p.themes.includes('endgame') ? 'endgame' : p.themes.includes('opening') ? 'opening' : null
  return {
    id: puzzleSrsId(p.id),
    category: phase === 'endgame' ? 'endgame' : 'tactic',
    fen: p.fen,
    setupFen: p.setupFen,
    setupMove: p.setupMove,
    solutionMoves: p.solutionMoves,
    themeTags: p.themes,
    rating: p.rating,
    ...newSm2State(today, dueInDays),
    createdAt: today,
    source: { kind: 'puzzle', ref: p.id },
  }
}

/** Add a catalog puzzle to the deck if it isn't there yet. */
export async function addPuzzleToDeck(puzzleId: string, today = dayKey(), dueInDays = 1): Promise<SRSItem | undefined> {
  const id = puzzleSrsId(puzzleId)
  const existing = await db.srsItems.get(id)
  if (existing) return existing
  const p = await db.puzzles.get(puzzleId)
  if (!p) return undefined
  const item = srsFromPuzzle(p, today, dueInDays)
  await db.srsItems.put(item)
  return item
}

/** Grade a card with SM-2 (once per session per card) and log the attempt. */
export async function gradeCard(itemId: string, result: ReviewResult, context: AttemptRow['context'], today = dayKey()) {
  return db.transaction('rw', db.srsItems, db.attempts, async () => {
    const item = await db.srsItems.get(itemId)
    if (!item) throw new Error(`Unknown SRS card ${itemId}`)
    const next = reviewItem(item, result, today)
    await db.srsItems.put(next)
    await db.attempts.add({ ...result, itemId, date: today, at: Date.now(), context })
    return next
  })
}

// ───────────────────────── rated puzzle trainer ─────────────────────────

/** Next unrated-recently puzzle closest to the user's rating. */
export async function nextTrainerPuzzle(rating: number, excludeIds: string[] = []): Promise<Puzzle | undefined> {
  const recent = new Set([
    ...excludeIds,
    ...(await db.attempts.where('context').equals('rated').reverse().limit(30).toArray()).map((a) => a.itemId),
  ])
  const all = await db.puzzles.toArray()
  const pool = all.filter((p) => !recent.has(p.id))
  const candidates = (pool.length ? pool : all).sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating))
  // A little variety among the closest few.
  return candidates[Math.floor(Math.random() * Math.min(5, candidates.length))]
}

/** Rated attempt: updates puzzle rating; misses are added to the SRS deck. */
export async function recordRatedAttempt(puzzleId: string, result: ReviewResult, today = dayKey()) {
  return db.transaction('rw', [db.profile, db.attempts, db.puzzles, db.srsItems], async () => {
    const profile = await getProfile()
    const puzzle = await db.puzzles.get(puzzleId)
    if (!puzzle) throw new Error(`Unknown puzzle ${puzzleId}`)
    const win = result.solved && result.firstTry && !result.usedHint
    const next = updateRating(profile.puzzleRating, puzzle.rating, win)
    await db.profile.put({ ...profile, puzzleRating: { rating: next.rating, games: next.games } })
    await db.attempts.add({ ...result, itemId: puzzleId, date: today, at: Date.now(), context: 'rated', ratingDelta: next.delta })
    let addedToDeck = false
    if (!win && !(await db.srsItems.get(puzzleSrsId(puzzleId)))) {
      await db.srsItems.put(srsFromPuzzle(puzzle, today, 1))
      addedToDeck = true
    }
    return { ...next, addedToDeck }
  })
}

// ───────────────────────── Woodpecker ─────────────────────────

export async function createWoodpeckerSet(opts: { rating: number; size?: number; name?: string }): Promise<WoodpeckerSetRow> {
  const size = opts.size ?? WOODPECKER_SIZE
  const all = await db.puzzles.toArray()
  const byDistance = [...all].sort((a, b) => Math.abs(a.rating - opts.rating) - Math.abs(b.rating - opts.rating) || a.id.localeCompare(b.id))
  const chosen = byDistance.slice(0, Math.min(size, all.length))
  // Fixed, shuffled order: the *same* sequence is replayed every cycle.
  const order = shuffle(chosen.map((p) => p.id), hash(`${Date.now()}`))
  const ratings = chosen.map((p) => p.rating)
  const set: WoodpeckerSetRow = {
    id: `wp-${Date.now().toString(36)}`,
    name: opts.name ?? `Set around ${opts.rating}`,
    createdAt: Date.now(),
    puzzleIds: order,
    ratingMin: Math.min(...ratings),
    ratingMax: Math.max(...ratings),
    currentCycle: 1,
    totalCycles: WOODPECKER_CYCLES,
    cycles: [{ cycle: 1, index: 0, elapsedMs: 0, mistakes: 0 }],
    status: 'active',
  }
  await db.transaction('rw', db.woodpeckerSets, async () => {
    await db.woodpeckerSets.where('status').equals('active').modify({ status: 'archived' })
    await db.woodpeckerSets.put(set)
  })
  return set
}

export const activeWoodpeckerSet = () => db.woodpeckerSets.where('status').equals('active').first()

export const currentCycle = (set: WoodpeckerSetRow) => set.cycles[set.cycles.length - 1]

/** Target time for a cycle: half of the previous cycle's time (none for cycle 1). */
export function cycleTargetMs(set: WoodpeckerSetRow, cycle: number): number | undefined {
  const prev = set.cycles.find((c) => c.cycle === cycle - 1)
  return prev?.completedAt ? Math.round(prev.elapsedMs / 2) : undefined
}

/**
 * Record one solved Woodpecker puzzle (from the Woodpecker page or a daily sprint).
 * `ms` is the active solving time; the stopwatch only runs while a puzzle is on screen.
 */
export async function recordWoodpeckerSolve(setId: string, ms: number, mistakes: number) {
  return db.transaction('rw', db.woodpeckerSets, db.attempts, async () => {
    const set = await db.woodpeckerSets.get(setId)
    if (!set || set.status !== 'active') throw new Error('No active Woodpecker set')
    const cyc = { ...currentCycle(set) }
    const puzzleId = set.puzzleIds[cyc.index]
    cyc.startedAt ??= Date.now()
    cyc.elapsedMs += ms
    cyc.mistakes += mistakes
    cyc.index += 1
    const cycles = [...set.cycles.slice(0, -1), cyc]
    let status: WoodpeckerSetRow['status'] = set.status
    let n = set.currentCycle
    let cycleFinished = false
    if (cyc.index >= set.puzzleIds.length) {
      cyc.completedAt = Date.now()
      cycleFinished = true
      if (n < set.totalCycles) {
        n += 1
        cycles.push({ cycle: n, index: 0, elapsedMs: 0, mistakes: 0 })
      } else status = 'complete'
    }
    const next = { ...set, cycles, currentCycle: n, status }
    await db.woodpeckerSets.put(next)
    await db.attempts.add({ itemId: puzzleId, solved: true, firstTry: mistakes === 0, usedHint: false, ms, date: dayKey(), at: Date.now(), context: 'woodpecker' })
    return { set: next, cycleFinished, setFinished: status === 'complete' }
  })
}

// ───────────────────────── lessons ─────────────────────────

export function nextLessonId(completed: Set<string>): { lessonId: string; review: boolean } | null {
  const next = LESSONS.find((l) => !completed.has(l.id))
  return next ? { lessonId: next.id, review: false } : null
}

/** Mark a lesson complete and turn each of its exercises into SRS cards (due tomorrow). */
export async function completeLesson(lessonId: string, today = dayKey()) {
  const lesson = LESSONS.find((l) => l.id === lessonId)
  if (!lesson) throw new Error(`Unknown lesson ${lessonId}`)
  await db.transaction('rw', db.lessonProgress, db.srsItems, async () => {
    const prev = await db.lessonProgress.get(lessonId)
    await db.lessonProgress.put({ lessonId, completedAt: Date.now(), timesCompleted: (prev?.timesCompleted ?? 0) + 1 })
    for (const [i, step] of lesson.steps.entries()) {
      if (!step.task) continue
      const id = `lesson:${lessonId}:${i}`
      if (await db.srsItems.get(id)) continue
      await db.srsItems.put({
        id,
        category: lesson.category as SRSCategory,
        fen: step.fen,
        solutionMoves: step.task.solution,
        themeTags: [lesson.title],
        rating: 400 + lesson.tier * 300,
        ...newSm2State(today, 1),
        createdAt: today,
        source: { kind: 'lesson', ref: lessonId },
        title: `${lesson.title}: ${step.task.prompt}`,
      })
    }
  })
}

// ───────────────────────── daily session ─────────────────────────

/** Today's session: created on first open of the day from whatever is due right now. */
export async function getOrCreateSession(today = dayKey()): Promise<DailySessionRow> {
  const existing = await db.sessions.get(today)
  if (existing) return existing
  const profile = await ensureSeeded()
  const rating = profile.puzzleRating.rating

  let wp = await activeWoodpeckerSet()
  if (!wp) wp = await createWoodpeckerSet({ rating })

  return db.transaction('rw', [db.sessions, db.srsItems, db.puzzles, db.lessonProgress, db.drillProgress], async () => {
    const again = await db.sessions.get(today)
    if (again) return again
    const items = await db.srsItems.toArray()
    const inDeck = new Set(items.map((i) => i.source.ref))
    const inWoodpecker = new Set(wp!.puzzleIds)
    const fresh = (await db.puzzles.toArray())
      .filter((p) => !inDeck.has(p.id))
      // Prefer puzzles that aren't in the Woodpecker set so reviews add new patterns.
      .sort((a, b) => Number(inWoodpecker.has(a.id)) - Number(inWoodpecker.has(b.id)) || Math.abs(a.rating - rating) - Math.abs(b.rating - rating))
      .map((p) => p.id)
    const completed = new Set((await db.lessonProgress.toArray()).map((l) => l.lessonId))
    const cyc = currentCycle(wp!)
    // Step 4 alternates: a completed lesson yesterday (or no lessons left) → an endgame drill today.
    const lesson = nextLessonId(completed)
    const prev = await db.sessions.where('date').below(today).last()
    const drillDay = !lesson || Boolean(prev?.plan.lesson && prev.progress.lessonDone)
    const plan = buildDailyPlan({
      today,
      items,
      newPuzzleIds: fresh,
      woodpecker: { setId: wp!.id, cycle: cyc.cycle, index: cyc.index, size: wp!.puzzleIds.length },
      lesson: drillDay ? null : lesson,
      drill: drillDay ? await nextDrillId() : null,
    })
    for (const pid of plan.introduced) {
      const p = await db.puzzles.get(pid)
      if (p) await db.srsItems.put(srsFromPuzzle(p, today, 0))
    }
    const row: DailySessionRow = { date: today, plan, progress: emptyProgress(), createdAt: Date.now() }
    await db.sessions.put(row)
    return row
  })
}

/**
 * Record progress on a session step. For card steps, the first attempt grades the card with
 * SM-2; a failed card stays in the step (re-queued by the UI) until solved.
 */
export async function recordSessionAttempt(
  date: DayKey,
  step: Exclude<StepKey, 'sprint' | 'lesson'>,
  itemId: string,
  result: ReviewResult,
): Promise<SessionUpdate> {
  return db.transaction('rw', [db.sessions, db.srsItems, db.attempts, db.profile], async () => {
    const s = await db.sessions.get(date)
    if (!s) throw new Error('No session')
    const progress = { ...s.progress, graded: [...s.progress.graded] }
    if (!progress.graded.includes(itemId)) {
      await gradeCard(itemId, result, step, date)
      progress.graded.push(itemId)
    }
    const doneKey = step === 'warmup' ? 'warmupDone' : 'reviewsDone'
    const solvedNow = result.solved && result.firstTry && !result.usedHint
    // Done once solved cleanly (first try, or on a later retry within the session).
    if (solvedNow && !progress[doneKey].includes(itemId)) progress[doneKey] = [...progress[doneKey], itemId]
    return finishIfComplete({ ...s, progress })
  })
}

export async function recordSprintSolve(date: DayKey, setId: string, ms: number, mistakes: number) {
  const wp = await recordWoodpeckerSolve(setId, ms, mistakes)
  const session = await db.transaction('rw', db.sessions, db.profile, async () => {
    const s = await db.sessions.get(date)
    if (!s) throw new Error('No session')
    return finishIfComplete({ ...s, progress: { ...s.progress, sprintDone: s.progress.sprintDone + 1 } })
  })
  return { ...wp, session }
}

export type SessionUpdate = DailySessionRow & { streakEvent?: { earnedFreeze: boolean; usedFreezes: number; current: number } }

export async function recordSessionLesson(date: DayKey, lessonId: string): Promise<SessionUpdate> {
  await completeLesson(lessonId, date)
  return db.transaction('rw', db.sessions, db.profile, async () => {
    const s = await db.sessions.get(date)
    if (!s) throw new Error('No session')
    if (s.plan.lesson?.lessonId !== lessonId) return s
    return finishIfComplete({ ...s, progress: { ...s.progress, lessonDone: true } })
  })
}

/** Persist the session; on first completion, extend the streak. Must run inside a rw tx on sessions+profile. */
async function finishIfComplete(s: DailySessionRow): Promise<SessionUpdate> {
  let streakEvent
  if (!s.completedAt && sessionComplete(s.plan, s.progress)) {
    s = { ...s, completedAt: Date.now() }
    const profile = await getProfile()
    const streak = completeDay(profile.streak, s.date)
    const { earnedFreeze, usedFreezes, ...state } = streak
    await db.profile.put({ ...profile, streak: state })
    streakEvent = { earnedFreeze, usedFreezes, current: state.current }
  }
  await db.sessions.put(s)
  return { ...s, streakEvent }
}

// ───────────────────────── utils ─────────────────────────

function hash(s: string): number {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}
function shuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr]
  let x = seed || 1
  for (let i = a.length - 1; i > 0; i--) {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5
    const j = (x >>> 0) % (i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ───────────────────────── Endgame drills (Milestone 3) ─────────────────────────

/** First drill never completed (in curriculum order); after that, the least recently practised. */
export async function nextDrillId(): Promise<string> {
  const prog = new Map((await db.drillProgress.toArray()).map((p) => [p.drillId, p]))
  const fresh = DRILLS.find((d) => !prog.get(d.id)?.successes)
  if (fresh) return fresh.id
  return [...DRILLS].sort((a, b) => (prog.get(a.id)?.lastAt ?? 0) - (prog.get(b.id)?.lastAt ?? 0))[0].id
}

export async function recordDrillResult(drillId: string, success: boolean) {
  await db.transaction('rw', db.drillProgress, async () => {
    const p = (await db.drillProgress.get(drillId)) ?? { drillId, attempts: 0, successes: 0 }
    await db.drillProgress.put({ ...p, attempts: p.attempts + 1, successes: p.successes + (success ? 1 : 0), lastResult: success ? 'success' : 'fail', lastAt: Date.now() })
  })
}

/** Daily step 4 when it is a drill: done once the drill is completed (or the user gives up after trying). */
export async function recordSessionDrill(date: DayKey, drillId: string): Promise<SessionUpdate> {
  return db.transaction('rw', db.sessions, db.profile, async () => {
    const s = await db.sessions.get(date)
    if (!s) throw new Error('No session')
    if (s.plan.drill !== drillId) return s
    return finishIfComplete({ ...s, progress: { ...s.progress, lessonDone: true } })
  })
}
