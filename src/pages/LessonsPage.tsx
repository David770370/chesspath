import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { completeLesson } from '../db/repo'
import { CURRICULUM, lessonById } from '../data/lessons'
import { navigate } from '../lib/router'
import { LessonPlayer } from '../components/lesson/LessonPlayer'

export function LessonsPage() {
  const progress = useLiveQuery(() => db.lessonProgress.toArray())
  const done = new Set(progress?.map((p) => p.lessonId))
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4">
      <div>
        <h1 className="text-xl font-bold">Curriculum: beginner → 1800</h1>
        <p className="text-sm text-stone-400">Bite-sized interactive lessons. Each exercise you complete becomes a review card in your daily queue.</p>
      </div>
      {CURRICULUM.map((tier) => (
        <section key={tier.tier} className="rounded-xl border border-stone-800 bg-stone-900/60">
          <header className="flex items-baseline justify-between border-b border-stone-800 px-4 py-3">
            <h2 className="font-semibold">Tier {tier.tier}: {tier.title}</h2>
            <span className="text-xs text-stone-500">{tier.range} Elo</span>
          </header>
          <ul className="grid gap-2 p-3 sm:grid-cols-2">
            {tier.topics.map((t) => {
              const lesson = t.lessonId ? lessonById(t.lessonId) : undefined
              if (!lesson)
                return (
                  <li key={t.title} className="rounded-lg border border-dashed border-stone-800 px-3 py-2 text-sm text-stone-500">
                    {t.title} <span className="text-xs">· coming soon</span>
                  </li>
                )
              const complete = done.has(lesson.id)
              return (
                <li key={t.title}>
                  <button
                    onClick={() => navigate(`/lessons/${lesson.id}`)}
                    className={`w-full rounded-lg border px-3 py-2 text-left transition hover:border-emerald-600 ${complete ? 'border-emerald-900 bg-emerald-950/30' : 'border-stone-700 bg-stone-800/60'}`}
                  >
                    <span className="flex items-center justify-between font-medium">
                      {lesson.title}
                      <span className="text-xs text-stone-400">{complete ? '✓ done' : `${lesson.steps.length} steps`}</span>
                    </span>
                    <span className="block text-xs text-stone-400">{lesson.summary}</span>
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

export function LessonRoute({ id }: { id: string }) {
  const lesson = lessonById(id)
  if (!lesson) return <p className="p-6">Lesson not found.</p>
  return (
    <div className="mx-auto max-w-6xl p-4">
      <button className="mb-2 text-sm text-stone-400 hover:text-white" onClick={() => navigate('/lessons')}>← All lessons</button>
      <LessonPlayer
        lesson={lesson}
        onFinish={async () => {
          await completeLesson(lesson.id)
          navigate('/lessons')
        }}
      />
    </div>
  )
}
