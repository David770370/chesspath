import { BoardLab } from './pages/BoardLab'

const NAV = [
  { label: 'Board Lab', ready: true },
  { label: 'Daily Training', ready: false, milestone: 2 },
  { label: 'Puzzles', ready: false, milestone: 2 },
  { label: 'Endgames', ready: false, milestone: 3 },
  { label: 'Game Review', ready: false, milestone: 3 },
  { label: 'Play Bots', ready: false, milestone: 4 },
]

export default function App() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-800 bg-stone-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <h1 className="text-lg font-bold tracking-tight">
            Chess<span className="text-emerald-400">Path</span>
          </h1>
          <nav className="flex flex-wrap gap-1 text-sm">
            {NAV.map((n) => (
              <span
                key={n.label}
                aria-current={n.ready ? 'page' : undefined}
                title={n.ready ? undefined : `Coming in Milestone ${n.milestone}`}
                className={`rounded-md px-3 py-1 ${n.ready ? 'bg-stone-800 font-medium text-white' : 'cursor-not-allowed text-stone-500'}`}
              >
                {n.label}
              </span>
            ))}
          </nav>
        </div>
      </header>
      <main>
        <BoardLab />
      </main>
    </div>
  )
}
