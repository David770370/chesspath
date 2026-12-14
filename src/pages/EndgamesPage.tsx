import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { recordDrillResult } from '../db/repo'
import { DRILLS, drillById } from '../lib/endgames/drills'
import { navigate } from '../lib/router'
import { EndgameTrainer } from '../components/endgame/EndgameTrainer'

const TIER_NAMES = { 1: 'Basic mates', 2: 'King and pawn', 3: 'Rook endgames & races', 4: 'Advanced technique' } as const

export function EndgamesPage() {
  const progress = useLiveQuery(() => db.drillProgress.toArray())
  const byId = new Map(progress?.map((p) => [p.drillId, p]))
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4">
      <div>
        <h1 className="text-xl font-bold">Endgame Simulator</h1>
        <p className="text-sm text-stone-400">
          Play the critical endgames against Stockfish at full strength. Strict mode: the moment a win slips to a draw (or a draw becomes lost) the drill stops and shows you the move that kept it.
        </p>
      </div>
      {([1, 2, 3, 4] as const).map((tier) => (
        <section key={tier} className="rounded-xl border border-stone-800 bg-stone-900/60">
          <header className="border-b border-stone-800 px-4 py-3 font-semibold">Tier {tier}: {TIER_NAMES[tier]}</header>
          <ul className="grid gap-2 p-3 sm:grid-cols-2">
            {DRILLS.filter((d) => d.tier === tier).map((d) => {
              const p = byId.get(d.id)
              return (
                <li key={d.id}>
                  <button
                    onClick={() => navigate(`/endgames/${d.id}`)}
                    className={`w-full rounded-lg border px-3 py-2 text-left transition hover:border-emerald-600 ${p?.successes ? 'border-emerald-900 bg-emerald-950/30' : 'border-stone-700 bg-stone-800/60'}`}
                  >
                    <span className="flex items-center justify-between font-medium">
                      {d.title}
                      {p?.successes ? <span className="text-emerald-400">✓</span> : null}
                    </span>
                    <span className="block text-xs text-stone-500">
                      {d.goal === 'win' ? 'Win it' : 'Hold the draw'} · {p ? `${p.successes}/${p.attempts} completed` : 'not tried yet'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function EndgameRoute({ id }: { id: string }) {
  const drill = drillById(id)
  if (!drill) return <p className="p-6">Unknown drill. <a className="underline" href="#/endgames">All endgames</a></p>
  return (
    <div className="mx-auto max-w-6xl p-4">
      <a href="#/endgames" className="text-sm text-stone-400 hover:text-white">← Endgames</a>
      <div className="mt-2">
        <EndgameTrainer
          key={drill.id}
          drill={drill}
          onResult={(ok) => void recordDrillResult(drill.id, ok)}
        />
      </div>
    </div>
  )
}
