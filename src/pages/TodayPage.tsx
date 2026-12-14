import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { activeWoodpeckerSet, getOrCreateSession } from '../db/repo'
import { dayKey } from '../lib/dates'
import { STEPS, sessionComplete, stepState, type StepKey } from '../lib/daily/plan'
import { viewStreak } from '../lib/streak'
import { lessonById } from '../data/lessons'
import { drillById } from '../lib/endgames/drills'
import { navigate } from '../lib/router'
import { Button } from '../components/ui'

const STEP_INFO: Record<StepKey, { n: number; title: string; blurb: string }> = {
  warmup: { n: 1, title: 'Blunder warm-up', blurb: 'Positions from your own recent losses.' },
  reviews: { n: 2, title: 'Spaced-repetition reviews', blurb: 'Tactics and lines due today (SM-2).' },
  sprint: { n: 3, title: 'Woodpecker sprint', blurb: 'Speed run through your fixed puzzle set.' },
  lesson: { n: 4, title: 'Lesson or Endgame drill', blurb: 'A curriculum bite, alternating with endgame technique.' },
}

export function TodayPage() {
  const today = dayKey()
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    getOrCreateSession(today).catch((e) => setError(String(e)))
  }, [today])
  const session = useLiveQuery(() => db.sessions.get(today), [today])
  const profile = useLiveQuery(() => db.profile.get('me'))
  const wp = useLiveQuery(() => activeWoodpeckerSet())
  const deck = useLiveQuery(async () => ({ total: await db.srsItems.count(), dueToday: await db.srsItems.where('nextReviewDate').belowOrEqual(today).count() }), [today])

  if (error) return <p className="p-6 text-red-300">Could not load today’s session: {error}</p>
  if (!session || !profile) return <p className="p-6 text-stone-400">Building today’s session…</p>

  const streak = viewStreak(profile.streak, today)
  const complete = sessionComplete(session.plan, session.progress)
  const nextStep = STEPS.find((s) => !stepState(session.plan, session.progress, s).complete)

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4">
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-stone-800 bg-gradient-to-br from-orange-950/60 to-stone-900 p-5 sm:col-span-2" data-testid="streak-card">
          <div className="flex items-center gap-4">
            <span className={`text-5xl ${streak.current ? '' : 'grayscale'}`} aria-hidden>🔥</span>
            <div>
              <p className="text-4xl font-black tabular-nums">{streak.current}<span className="ml-2 text-base font-medium text-stone-400">day streak</span></p>
              <p className="text-sm text-stone-400">
                Best {profile.streak.best} · {'❄️'.repeat(profile.streak.freezes) || 'no'} streak freeze{profile.streak.freezes === 1 ? '' : 's'}
                <span className="text-stone-500"> (earn 1 every 7 days)</span>
              </p>
            </div>
          </div>
          <p className="mt-3 text-sm text-stone-300">
            {streak.status === 'done-today' && 'Today’s session is done — streak extended. See you tomorrow!'}
            {streak.status === 'pending' && 'Finish today’s session to extend your streak.'}
            {streak.status === 'none' && 'Complete your first daily session to start a streak.'}
            {streak.status === 'frozen' && `You missed ${streak.missed} day${streak.missed > 1 ? 's' : ''}. Finish today and a streak freeze will cover it.`}
            {streak.status === 'broken' && 'Your streak reset — nothing else is lost. Your reviews simply waited for you.'}
          </p>
        </div>
        <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-5">
          <p className="text-xs font-semibold tracking-wider text-stone-500 uppercase">Puzzle rating</p>
          <p className="text-3xl font-bold tabular-nums" data-testid="rating">{profile.puzzleRating.rating}</p>
          <p className="text-xs text-stone-500">{profile.puzzleRating.games} rated puzzles{profile.puzzleRating.games < 20 ? ' · provisional' : ''}</p>
          <p className="mt-3 text-xs text-stone-400">Deck: {deck?.total ?? 0} cards · {deck?.dueToday ?? 0} due today</p>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="text-xl font-bold">Today’s training</h2>
            <p className="text-sm text-stone-400">Built from what’s due right now. Missed days don’t pile up — the queue just waits.</p>
          </div>
          {nextStep && <Button variant="primary" onClick={() => navigate(`/today/${nextStep}`)}>{session.progress.graded.length || session.progress.sprintDone ? 'Continue' : 'Start session'} →</Button>}
        </div>
        {complete && (
          <p className="mb-3 rounded-lg border border-emerald-800 bg-emerald-950/60 px-4 py-3 text-emerald-200" data-testid="session-complete">
            ✓ Session complete. Great work — come back tomorrow for fresh reviews.
          </p>
        )}
        <ol className="grid gap-3 sm:grid-cols-2">
          {STEPS.map((key) => {
            const st = stepState(session.plan, session.progress, key)
            const info = STEP_INFO[key]
            let detail = `${st.done}/${st.total}`
            if (key === 'warmup' && st.empty) detail = 'No blunders yet'
            if (key === 'sprint' && wp) detail += ` · Cycle ${wp.currentCycle}/${wp.totalCycles}`
            if (key === 'lesson') detail = session.plan.drill ? `Endgame: ${drillById(session.plan.drill)?.title ?? ''}` : session.plan.lesson ? lessonById(session.plan.lesson.lessonId)?.title ?? '' : 'All lessons done'
            const pct = st.total ? (st.done / st.total) * 100 : 100
            return (
              <li key={key} data-testid={`step-${key}`} className={`rounded-xl border p-4 ${st.complete ? 'border-emerald-900 bg-emerald-950/20' : 'border-stone-800 bg-stone-900/70'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-stone-500 uppercase">Step {info.n}</p>
                    <h3 className="font-semibold">{info.title}</h3>
                    <p className="text-sm text-stone-400">{info.blurb}</p>
                  </div>
                  {st.complete ? (
                    <span className="text-xl text-emerald-400" aria-label="complete">✓</span>
                  ) : (
                    <Button onClick={() => navigate(`/today/${key}`)}>{st.done ? 'Continue' : 'Start'}</Button>
                  )}
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded bg-stone-800"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
                <p className="mt-1.5 text-xs text-stone-400">{detail}</p>
                {key === 'warmup' && st.empty && (
                  <p className="mt-1 text-xs text-stone-500">Review a game in Game Review and your mistakes become warm-up puzzles.</p>
                )}
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
