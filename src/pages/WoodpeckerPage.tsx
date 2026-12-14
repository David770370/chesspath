import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type WoodpeckerSetRow } from '../db/db'
import { activeWoodpeckerSet, createWoodpeckerSet, currentCycle, cycleTargetMs, recordWoodpeckerSolve, WOODPECKER_SIZE } from '../db/repo'
import { PuzzlePlayer, type PuzzleOutcome } from '../components/puzzle/PuzzlePlayer'
import { Button, Panel } from '../components/ui'
import { useStopwatch } from '../hooks/useStopwatch'
import { formatMs } from '../lib/ui/format'

/**
 * Woodpecker Method: one fixed set of puzzles solved in full, again and again (4 cycles),
 * aiming to halve the total time each cycle so the patterns become automatic.
 */
export function WoodpeckerPage() {
  const active = useLiveQuery(() => activeWoodpeckerSet())
  const latest = useLiveQuery(() => db.woodpeckerSets.orderBy('createdAt').last())
  const profile = useLiveQuery(() => db.profile.get('me'))
  const [solving, setSolving] = useState(false)
  const [creating, setCreating] = useState(false)

  if (active === undefined && latest === undefined && !profile) return <p className="p-6 text-stone-400">Loading…</p>
  const set = active ?? (latest?.status === 'complete' ? latest : undefined)

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Woodpecker Method</h1>
          <p className="max-w-2xl text-sm text-stone-400">
            Solve the same {WOODPECKER_SIZE} puzzles four times. Each cycle, try to finish in half the time of the last one.
            Repetition at speed turns patterns into instinct. Your daily sprint uses this set too.
          </p>
        </div>
        {!solving && <Button onClick={() => setCreating((c) => !c)}>{creating ? 'Cancel' : '＋ New set'}</Button>}
      </div>
      {(creating || !set) && !solving && <CreateSet defaultRating={profile?.puzzleRating.rating ?? 800} replacing={Boolean(active)} onCreated={() => setCreating(false)} />}
      {set && !creating && (solving && active ? <Solver set={active} onPause={() => setSolving(false)} /> : <Overview set={set} onStart={() => setSolving(true)} />)}
    </div>
  )
}

function CreateSet({ defaultRating, replacing, onCreated }: { defaultRating: number; replacing: boolean; onCreated: () => void }) {
  const [rating, setRating] = useState(defaultRating)
  const [size, setSize] = useState(WOODPECKER_SIZE)
  const [busy, setBusy] = useState(false)
  return (
    <Panel title="Create a Woodpecker set">
      <form
        className="flex flex-wrap items-end gap-4 p-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          await createWoodpeckerSet({ rating, size })
          setBusy(false)
          onCreated()
        }}
      >
        <label className="text-sm">
          <span className="block text-stone-400">Centre rating</span>
          <input type="number" min={400} max={2800} step={50} value={rating} onChange={(e) => setRating(Number(e.target.value))} className="mt-1 w-28 rounded-md border border-stone-700 bg-stone-950 px-2 py-1" />
        </label>
        <label className="text-sm">
          <span className="block text-stone-400">Puzzles</span>
          <input type="number" min={5} max={100} value={size} onChange={(e) => setSize(Number(e.target.value))} className="mt-1 w-20 rounded-md border border-stone-700 bg-stone-950 px-2 py-1" />
        </label>
        <Button type="submit" variant="primary" disabled={busy}>Create set</Button>
        <p className="w-full text-xs text-stone-500">Picks the {size} puzzles closest to that rating, in a fixed shuffled order.{replacing && ' Your current set will be archived.'}</p>
      </form>
    </Panel>
  )
}

function Overview({ set, onStart }: { set: WoodpeckerSetRow; onStart: () => void }) {
  const cyc = currentCycle(set)
  const target = cycleTargetMs(set, cyc.cycle)
  const finished = set.status === 'complete'
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
      <Panel title={set.name}>
        <div className="space-y-3 p-4">
          <p className="text-sm text-stone-400">{set.puzzleIds.length} puzzles · rated {set.ratingMin}–{set.ratingMax}</p>
          {finished ? (
            <p className="rounded-md bg-emerald-950 px-3 py-2 text-emerald-300">🎉 All {set.totalCycles} cycles complete! Create a new set to keep training.</p>
          ) : (
            <>
              <p className="text-2xl font-bold" data-testid="wp-cycle">Cycle {cyc.cycle} of {set.totalCycles}</p>
              <div className="h-2 overflow-hidden rounded bg-stone-800"><div className="h-full bg-emerald-500" style={{ width: `${(cyc.index / set.puzzleIds.length) * 100}%` }} /></div>
              <p className="text-sm text-stone-400" data-testid="wp-progress">{cyc.index}/{set.puzzleIds.length} solved · {formatMs(cyc.elapsedMs)} so far{target != null && <> · target <b className="text-white">{formatMs(target)}</b></>}</p>
              <Button variant="primary" onClick={onStart}>{cyc.index ? 'Continue cycle' : `Start cycle ${cyc.cycle}`} ⏱</Button>
            </>
          )}
        </div>
      </Panel>
      <Panel title="Cycle history">
        <table className="w-full text-sm" data-testid="wp-history">
          <thead className="text-left text-xs text-stone-500">
            <tr><th className="px-4 py-2">Cycle</th><th>Time</th><th>Target</th><th>Mistakes</th><th /></tr>
          </thead>
          <tbody>
            {Array.from({ length: set.totalCycles }, (_, i) => i + 1).map((n) => {
              const c = set.cycles.find((x) => x.cycle === n)
              const t = cycleTargetMs(set, n)
              const met = c?.completedAt && t != null ? c.elapsedMs <= t : undefined
              return (
                <tr key={n} className="border-t border-stone-800">
                  <td className="px-4 py-2">{n}</td>
                  <td className="tabular-nums">{c?.completedAt ? formatMs(c.elapsedMs) : c ? `${formatMs(c.elapsedMs)}…` : '—'}</td>
                  <td className="tabular-nums text-stone-400">{t != null ? formatMs(t) : n === 1 ? 'baseline' : '—'}</td>
                  <td className="tabular-nums">{c ? c.mistakes : '—'}</td>
                  <td>{met === true ? '✅' : met === false ? '⏳' : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}

function Solver({ set, onPause }: { set: WoodpeckerSetRow; onPause: () => void }) {
  const cyc = currentCycle(set)
  const puzzleId = set.puzzleIds[cyc.index]
  const puzzle = useLiveQuery(() => db.puzzles.get(puzzleId), [puzzleId])
  const [running, setRunning] = useState(true)
  const watch = useStopwatch(running)
  const outcome = useRef<PuzzleOutcome | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const target = cycleTargetMs(set, cyc.cycle)
  if (!puzzle || puzzle.id !== puzzleId) return <p className="text-stone-400">Loading…</p>
  const total = cyc.elapsedMs + watch.elapsed

  const next = async () => {
    const o = outcome.current
    if (!o) return
    outcome.current = null
    const r = await recordWoodpeckerSolve(set.id, Math.round(watch.read()), o.mistakes)
    watch.reset()
    setRunning(true)
    if (r.setFinished) {
      setBanner(null)
      onPause()
    } else if (r.cycleFinished) {
      const done = r.set.cycles.find((c) => c.cycle === cyc.cycle)!
      setBanner(`Cycle ${cyc.cycle} done in ${formatMs(done.elapsedMs)}. Target for cycle ${cyc.cycle + 1}: ${formatMs(done.elapsedMs / 2)}.`)
      onPause()
    }
  }
  return (
    <>
      {banner && <p className="rounded-md bg-emerald-950 px-3 py-2 text-emerald-300">{banner}</p>}
      <PuzzlePlayer
        key={`${set.id}-${cyc.cycle}-${cyc.index}`}
        puzzle={puzzle}
        mode="speed"
        onComplete={(o) => {
          outcome.current = o
          setRunning(false)
        }}
        onNext={() => void next()}
        autoNextMs={350}
        side={
          <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-4">
            <p className="text-xs font-semibold tracking-wider text-stone-500 uppercase">Cycle {cyc.cycle}/{set.totalCycles} · puzzle {cyc.index + 1}/{set.puzzleIds.length}</p>
            <p className={`mt-1 font-mono text-4xl tabular-nums ${target != null && total > target ? 'text-amber-300' : ''}`} data-testid="stopwatch">{formatMs(total)}</p>
            <p className="text-xs text-stone-400">{target != null ? <>Target {formatMs(target)} (half of last cycle)</> : 'Cycle 1 sets your baseline time.'}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded bg-stone-800"><div className="h-full bg-emerald-500" style={{ width: `${(cyc.index / set.puzzleIds.length) * 100}%` }} /></div>
            <Button variant="ghost" className="mt-3" onClick={onPause}>⏸ Pause</Button>
          </div>
        }
      />
    </>
  )
}
