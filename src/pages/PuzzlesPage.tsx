import { useCallback, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { ensureSeeded, nextTrainerPuzzle, recordRatedAttempt } from '../db/repo'
import type { Puzzle } from '../lib/puzzles/lichess'
import { MOTIF_EXCLUDE, themeLabel } from '../lib/puzzles/lichess'
import { PuzzlePlayer, type PuzzleOutcome } from '../components/puzzle/PuzzlePlayer'

async function pickPuzzle(exclude: string[] = []) {
  const p = await ensureSeeded()
  return (await nextTrainerPuzzle(p.puzzleRating.rating, exclude)) ?? null
}

/** Rated tactics trainer: puzzles near your rating; simplified Elo; misses join the SRS deck. */
export function PuzzlesPage() {
  const profile = useLiveQuery(() => db.profile.get('me'))
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [result, setResult] = useState<{ delta: number; addedToDeck: boolean; win: boolean } | null>(null)
  const [history, setHistory] = useState<{ id: string; win: boolean; delta: number }[]>([])

  const load = useCallback(async (exclude: string[] = []) => {
    setPuzzle(await pickPuzzle(exclude))
    setResult(null)
  }, [])
  useEffect(() => {
    let alive = true
    pickPuzzle().then((p) => alive && setPuzzle(p))
    return () => {
      alive = false
    }
  }, [])

  const onComplete = async (o: PuzzleOutcome) => {
    if (!puzzle) return
    const win = o.solved && o.firstTry && !o.usedHint
    const r = await recordRatedAttempt(puzzle.id, o)
    setResult({ delta: r.delta, addedToDeck: r.addedToDeck, win })
    setHistory((h) => [{ id: puzzle.id, win, delta: r.delta }, ...h].slice(0, 12))
  }

  if (!puzzle || !profile) return <p className="p-6 text-stone-400">Loading puzzles…</p>
  const motifs = puzzle.themes.filter((t) => !MOTIF_EXCLUDE.has(t))
  return (
    <div className="mx-auto max-w-6xl p-4">
      <PuzzlePlayer
        key={puzzle.id}
        puzzle={puzzle}
        onComplete={(o) => void onComplete(o)}
        onNext={() => void load([puzzle.id])}
        nextLabel="Next puzzle"
        side={
          <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-4">
            <p className="text-xs font-semibold tracking-wider text-stone-500 uppercase">Your puzzle rating</p>
            <p className="flex items-baseline gap-2 text-3xl font-bold tabular-nums" data-testid="trainer-rating">
              {profile.puzzleRating.rating}
              {result && (
                <span className={`text-base font-semibold ${result.delta >= 0 ? 'text-emerald-400' : 'text-red-400'}`} data-testid="rating-delta">
                  {result.delta >= 0 ? '+' : ''}{result.delta}
                </span>
              )}
            </p>
            {result ? (
              <div className="mt-3 space-y-1 text-sm">
                <p className="text-stone-300">Puzzle rated <b>{puzzle.rating}</b>{motifs.length > 0 && <> · {motifs.map(themeLabel).join(', ')}</>}</p>
                {result.addedToDeck && <p className="text-amber-300">Added to your review deck — you’ll see it again tomorrow.</p>}
                {puzzle.url && <a className="text-xs text-sky-400 hover:underline" href={puzzle.url} target="_blank" rel="noreferrer">View on Lichess ↗</a>}
              </div>
            ) : (
              <p className="mt-2 text-xs text-stone-500">Solve without mistakes or hints to gain rating. Theme revealed afterwards.</p>
            )}
            {history.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1" aria-label="Recent results">
                {history.map((h, i) => (
                  <span key={i} title={`${h.delta >= 0 ? '+' : ''}${h.delta}`} className={`size-5 rounded text-center text-xs leading-5 ${h.win ? 'bg-emerald-700' : 'bg-red-800'}`}>{h.win ? '✓' : '✗'}</span>
                ))}
              </div>
            )}
          </div>
        }
      />
    </div>
  )
}
