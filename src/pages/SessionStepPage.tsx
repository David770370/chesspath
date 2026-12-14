import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { activeWoodpeckerSet, currentCycle, getOrCreateSession, recordDrillResult, recordSessionAttempt, recordSessionDrill, recordSessionLesson, recordSprintSolve } from '../db/repo'
import { dayKey } from '../lib/dates'
import { STEPS, stepState, type StepKey } from '../lib/daily/plan'
import { navigate } from '../lib/router'
import { lessonById } from '../data/lessons'
import { PuzzlePlayer, type PuzzleOutcome } from '../components/puzzle/PuzzlePlayer'
import { LessonPlayer } from '../components/lesson/LessonPlayer'
import { EndgameTrainer } from '../components/endgame/EndgameTrainer'
import { drillById } from '../lib/endgames/drills'
import { Button } from '../components/ui'
import { useStopwatch } from '../hooks/useStopwatch'
import { formatMs } from '../lib/ui/format'

const TITLES: Record<StepKey, string> = { warmup: 'Blunder warm-up', reviews: 'SRS reviews', sprint: 'Woodpecker sprint', lesson: 'Lesson / Endgame drill' }

export function SessionStepPage({ step }: { step: StepKey }) {
  const today = dayKey()
  useEffect(() => void getOrCreateSession(today), [today])
  const session = useLiveQuery(() => db.sessions.get(today), [today])
  // While a runner is on screen it decides when to show the "step complete" view, so the
  // last puzzle's feedback isn't yanked away the instant the step completes.
  const [engaged, setEngaged] = useState(false)
  if (!session) return <p className="p-6 text-stone-400">Loading…</p>

  const st = stepState(session.plan, session.progress, step)
  const nextStep = STEPS.find((s) => s !== step && !stepState(session.plan, session.progress, s).complete)

  const doneView = (
    <div className="mx-auto mt-10 max-w-md rounded-xl border border-emerald-800 bg-emerald-950/40 p-6 text-center" data-testid="step-done">
      <p className="text-4xl">✓</p>
      <h2 className="mt-2 text-xl font-bold">{TITLES[step]} {st.empty ? '— nothing due' : 'complete'}</h2>
      {st.empty && step === 'warmup' && <p className="mt-2 text-sm text-stone-400">No blunders from your games yet. <a className="underline" href="#/play">Play a bot</a> or import a game in <a className="underline" href="#/review">Game Review</a>, and your worst moves show up here as puzzles.</p>}
      <div className="mt-5 flex justify-center gap-2">
        <Button onClick={() => navigate('/')}>Back to Today</Button>
        {nextStep && <Button variant="primary" onClick={() => navigate(`/today/${nextStep}`)}>Next: {TITLES[nextStep]} →</Button>}
      </div>
    </div>
  )

  const header = (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div>
        <button className="text-sm text-stone-400 hover:text-white" onClick={() => navigate('/')}>← Today</button>
        <h1 className="text-xl font-bold">{TITLES[step]}</h1>
      </div>
      <p className="text-sm text-stone-400 tabular-nums" data-testid="step-progress">{st.done}/{st.total}</p>
    </div>
  )

  if (st.complete && !engaged && step !== 'lesson') return <div className="mx-auto max-w-6xl p-4">{header}{doneView}</div>
  if (step === 'lesson' && session.plan.drill) {
    const drill = drillById(session.plan.drill)
    if (!drill || session.progress.lessonDone) return <div className="mx-auto max-w-6xl p-4">{header}{doneView}</div>
    return (
      <div className="mx-auto max-w-6xl p-4">
        {header}
        <DrillStep date={today} drillId={drill.id} />
      </div>
    )
  }
  if (step === 'lesson') {
    const lesson = session.plan.lesson && lessonById(session.plan.lesson.lessonId)
    if (!lesson || session.progress.lessonDone) return <div className="mx-auto max-w-6xl p-4">{header}{doneView}</div>
    return (
      <div className="mx-auto max-w-6xl p-4">
        {header}
        <LessonPlayer lesson={lesson} onFinish={() => void recordSessionLesson(today, lesson.id)} finishLabel="Finish lesson" />
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-6xl p-4">
      {header}
      {step === 'sprint' ? (
        <SprintRunner date={today} remaining={st.total - st.done} onEngaged={setEngaged} />
      ) : (
        <CardRunner date={today} step={step} ids={step === 'warmup' ? session.plan.warmup : session.plan.reviews} done={step === 'warmup' ? session.progress.warmupDone : session.progress.reviewsDone} onEngaged={setEngaged} />
      )}
    </div>
  )
}

/** Steps 1–2: SRS cards. A missed card goes to the back of the queue until solved cleanly. */
function CardRunner({ date, step, ids, done, onEngaged }: { date: string; step: 'warmup' | 'reviews'; ids: string[]; done: string[]; onEngaged: (v: boolean) => void }) {
  const [queue, setQueue] = useState<string[]>(() => ids.filter((id) => !done.includes(id)))
  const [attempt, setAttempt] = useState(0)
  const [missed, setMissed] = useState(0)
  const [lastClean, setLastClean] = useState(false)
  const current = queue[0]
  const card = useLiveQuery(() => (current ? db.srsItems.get(current) : undefined), [current])
  useEffect(() => onEngaged(Boolean(current)), [current, onEngaged])
  if (!current) return null
  // useLiveQuery returns the previous row while the next loads: wait for the matching card.
  if (!card || card.id !== current) return <p className="text-stone-400">Loading card…</p>

  const onComplete = (o: PuzzleOutcome) => {
    const clean = o.solved && o.firstTry && !o.usedHint
    setLastClean(clean)
    if (!clean) setMissed((m) => m + 1)
    void recordSessionAttempt(date, step, current, o)
  }
  const onNext = () => {
    setQueue((q) => (lastClean ? q.slice(1) : [...q.slice(1), q[0]]))
    setAttempt((a) => a + 1)
  }
  return (
    <PuzzlePlayer
      key={`${current}-${attempt}`}
      puzzle={{ id: card.id, fen: card.fen, solutionMoves: card.solutionMoves, setupFen: card.setupFen, setupMove: card.setupMove, alsoAccept: card.alsoAccept }}
      prompt={card.title}
      onComplete={onComplete}
      onNext={onNext}
      nextLabel={queue.length === 1 && lastClean ? 'Finish step' : 'Next card'}
      side={
        <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-4 text-sm">
          <p className="text-stone-400">{queue.length} card{queue.length === 1 ? '' : 's'} left in this step</p>
          <p className="mt-1 text-xs text-stone-500">
            {card.category === 'user_blunder' ? 'From your game' : card.source.kind === 'lesson' ? 'Lesson exercise' : `Rated ${card.rating}`}
            {card.repetitions > 0 && ` · reviewed ${card.repetitions}× · next gap ${card.interval}d`}
            {card.lapses > 0 && ` · missed ${card.lapses}×`}
          </p>
          {missed > 0 && <p className="mt-2 text-xs text-amber-300">Missed cards return at the end of this step until you solve them cleanly.</p>}
        </div>
      }
    />
  )
}

/** Step 3: continues the active Woodpecker set (same puzzles, same order, every cycle). */
function SprintRunner({ date, remaining, onEngaged }: { date: string; remaining: number; onEngaged: (v: boolean) => void }) {
  const set = useLiveQuery(() => activeWoodpeckerSet())
  const cyc = set ? currentCycle(set) : undefined
  const puzzleId = set && cyc ? set.puzzleIds[cyc.index] : undefined
  const puzzle = useLiveQuery(() => (puzzleId ? db.puzzles.get(puzzleId) : undefined), [puzzleId])
  const [solving, setSolving] = useState(true)
  const watch = useStopwatch(solving && remaining > 0)
  const [n, setN] = useState(0)
  const outcome = useRef<PuzzleOutcome | null>(null)
  useEffect(() => onEngaged(remaining > 0), [remaining, onEngaged])
  if (!set || !cyc || !puzzle || puzzle.id !== puzzleId) return <p className="text-stone-400">Loading set…</p>

  const onComplete = (o: PuzzleOutcome) => {
    outcome.current = o
    setSolving(false)
  }
  const onNext = async () => {
    const o = outcome.current
    if (!o) return
    outcome.current = null
    await recordSprintSolve(date, set.id, Math.round(watch.read()), o.mistakes)
    watch.reset()
    setN((x) => x + 1)
    setSolving(true)
  }
  return (
    <PuzzlePlayer
      key={`${set.id}-${cyc.cycle}-${cyc.index}-${n}`}
      puzzle={{ id: puzzle.id, fen: puzzle.fen, solutionMoves: puzzle.solutionMoves, setupFen: puzzle.setupFen, setupMove: puzzle.setupMove }}
      mode="speed"
      onComplete={onComplete}
      onNext={() => void onNext()}
      autoNextMs={350}
      side={
        <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-4">
          <p className="text-xs font-semibold tracking-wider text-stone-500 uppercase">Cycle {cyc.cycle}/{set.totalCycles} · puzzle {cyc.index + 1}/{set.puzzleIds.length}</p>
          <p className="mt-1 font-mono text-3xl tabular-nums" data-testid="stopwatch">{formatMs(cyc.elapsedMs + watch.elapsed)}</p>
          <p className="text-xs text-stone-500">{remaining} left in today’s sprint. Speed matters: the clock only runs while a puzzle is on screen.</p>
        </div>
      }
    />
  )
}

/** Daily step 4 on drill days: complete the drill, or after three honest tries, move on. */
function DrillStep({ date, drillId }: { date: string; drillId: string }) {
  const drill = drillById(drillId)!
  const [fails, setFails] = useState(0)
  const [won, setWon] = useState(false)
  return (
    <>
      <EndgameTrainer
        drill={drill}
        onResult={(ok) => {
          void recordDrillResult(drillId, ok)
          if (ok) setWon(true)
          else setFails((f) => f + 1)
        }}
      />
      {(won || fails >= 3) && (
        <div className="mt-4 flex items-center justify-end gap-3">
          {!won && <span className="text-sm text-stone-400">Tough one — it will come back in a later session.</span>}
          <Button variant="primary" onClick={() => void recordSessionDrill(date, drillId)}>Finish step</Button>
        </div>
      )}
    </>
  )
}
