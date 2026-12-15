import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db/db'
import { ensureSeeded } from './db/repo'
import { useRoute, navigate } from './lib/router'
import { dayKey } from './lib/dates'
import { viewStreak } from './lib/streak'
import type { StepKey } from './lib/daily/plan'
import { BoardLab } from './pages/BoardLab'
import { TodayPage } from './pages/TodayPage'
import { SessionStepPage } from './pages/SessionStepPage'
import { PuzzlesPage } from './pages/PuzzlesPage'
import { WoodpeckerPage } from './pages/WoodpeckerPage'
import { LessonRoute, LessonsPage } from './pages/LessonsPage'
import { ReviewGameRoute, ReviewListPage } from './pages/ReviewPage'
import { EndgameRoute, EndgamesPage } from './pages/EndgamesPage'
import { PlayPage } from './pages/PlayPage'
import { SettingsPage } from './pages/SettingsPage'

const NAV: { label: string; path?: string }[] = [
  { label: 'Today', path: '' },
  { label: 'Puzzles', path: 'puzzles' },
  { label: 'Woodpecker', path: 'woodpecker' },
  { label: 'Lessons', path: 'lessons' },
  { label: 'Board Lab', path: 'board' },
  { label: 'Endgames', path: 'endgames' },
  { label: 'Game Review', path: 'review' },
  { label: 'Play Bots', path: 'play' },
]
const STEP_KEYS: StepKey[] = ['warmup', 'reviews', 'sprint', 'lesson']

export default function App() {
  useEffect(() => {
    void ensureSeeded()
    // Ask the browser not to evict our IndexedDB under storage pressure (granted silently for installed apps).
    void navigator.storage?.persist?.().catch(() => undefined)
  }, [])
  const route = useRoute()
  const profile = useLiveQuery(() => db.profile.get('me'))
  const streak = profile ? viewStreak(profile.streak, dayKey()) : undefined
  const section = route[0] ?? ''
  const activeSection = section === 'today' ? '' : section

  let page
  if (section === '' ) page = <TodayPage />
  else if (section === 'today' && STEP_KEYS.includes(route[1] as StepKey)) page = <SessionStepPage key={route[1]} step={route[1] as StepKey} />
  else if (section === 'puzzles') page = <PuzzlesPage />
  else if (section === 'woodpecker') page = <WoodpeckerPage />
  else if (section === 'lessons' && route[1]) page = <LessonRoute key={route[1]} id={route[1]} />
  else if (section === 'lessons') page = <LessonsPage />
  else if (section === 'play') page = <PlayPage />
  else if (section === 'settings') page = <SettingsPage />
  else if (section === 'endgames' && route[1]) page = <EndgameRoute key={route[1]} id={route[1]} />
  else if (section === 'endgames') page = <EndgamesPage />
  else if (section === 'review' && route[1]) page = <ReviewGameRoute key={route[1]} id={route[1]} />
  else if (section === 'review') page = <ReviewListPage />
  else if (section === 'board') page = <BoardLab />
  else page = <p className="p-6">Page not found. <button className="underline" onClick={() => navigate('/')}>Go to Today</button></p>

  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-800 bg-stone-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <a href="#/" className="order-1 text-lg font-bold tracking-tight">
            Chess<span className="text-emerald-400">Path</span>
          </a>
          {/* Phones: one swipeable row of tabs under the logo. Desktop: inline, wrapping. */}
          <nav className="order-3 -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 text-sm [scrollbar-width:none] lg:order-2 lg:mx-0 lg:w-auto lg:flex-1 lg:flex-wrap lg:overflow-visible lg:px-0">
            {NAV.map((n) =>
              n.path !== undefined ? (
                <a
                  key={n.label}
                  href={`#/${n.path}`}
                  aria-current={activeSection === n.path ? 'page' : undefined}
                  className={`shrink-0 rounded-md px-3 py-1 whitespace-nowrap ${activeSection === n.path ? 'bg-stone-800 font-medium text-white' : 'text-stone-300 hover:bg-stone-800/60'}`}
                >
                  {n.label}
                </a>
              ) : null,
            )}
          </nav>
          {profile && (
            <div className="order-2 ml-auto flex items-center gap-3 text-sm tabular-nums lg:order-3 lg:ml-0" aria-label="Streak and rating">
              <span title="Day streak">🔥 {streak?.current ?? 0}</span>
              <span title="Puzzle rating" className="text-stone-400">♟ {profile.puzzleRating.rating}</span>
              <a href="#/settings" title="Settings & backup" aria-label="Settings and backup" className={`rounded-md px-1.5 py-0.5 text-base hover:bg-stone-800 ${activeSection === 'settings' ? 'bg-stone-800' : ''}`}>⚙</a>
            </div>
          )}
        </div>
      </header>
      <main>{page}</main>
    </div>
  )
}
