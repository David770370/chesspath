import { useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { ChessBoard, type BoardShape } from '../board/ChessBoard'
import { PuzzlePlayer } from '../puzzle/PuzzlePlayer'
import { Button } from '../ui'
import type { Lesson } from '../../lib/lessons/types'
import { sideOf } from '../../lib/chess/logic'

/** Renders `**bold**` and `*italic*` in lesson text. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') ? <strong key={i} className="text-white">{p.slice(2, -2)}</strong> : p.startsWith('*') ? <em key={i}>{p.slice(1, -1)}</em> : p,
      )}
    </>
  )
}

/** Step-by-step lesson: explanation steps with board annotations, and interactive exercises. */
export function LessonPlayer({ lesson, onFinish, finishLabel = 'Finish lesson' }: { lesson: Lesson; onFinish: () => void; finishLabel?: string }) {
  const [idx, setIdx] = useState(0)
  const [solved, setSolved] = useState<Record<number, boolean>>({})
  const step = lesson.steps[idx]
  const last = idx === lesson.steps.length - 1
  const canAdvance = !step.task || solved[idx]
  const shapes = useMemo<BoardShape[]>(() => (step.shapes ?? []).map((s) => ({ orig: s.orig, dest: s.dest, brush: s.brush ?? 'green' }) as BoardShape), [step])

  const header = (
    <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-4">
      <p className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
        Tier {lesson.tier} · Step {idx + 1} of {lesson.steps.length}
      </p>
      <h2 className="mt-1 text-lg font-bold">{lesson.title}</h2>
      <div className="mt-2 flex gap-1" aria-hidden>
        {lesson.steps.map((s, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded ${i < idx || solved[i] ? 'bg-emerald-500' : i === idx ? 'bg-stone-400' : 'bg-stone-700'} ${s.task ? '' : 'opacity-70'}`} />
        ))}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-stone-300" data-testid="lesson-text">
        <RichText text={step.text} />
      </p>
      {step.task && solved[idx] && <p className="mt-3 rounded-md bg-emerald-950 px-3 py-2 text-sm text-emerald-300">{step.task.success}</p>}
      <div className="mt-4 flex gap-2">
        <Button variant="ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>← Back</Button>
        {last ? (
          <Button variant="primary" disabled={!canAdvance} onClick={onFinish}>{finishLabel} ✓</Button>
        ) : (
          <Button variant="primary" disabled={!canAdvance} onClick={() => setIdx(idx + 1)}>Continue →</Button>
        )}
      </div>
    </div>
  )

  if (step.task) {
    return (
      <PuzzlePlayer
        key={`${lesson.id}-${idx}`}
        puzzle={{ id: `${lesson.id}-${idx}`, fen: step.fen, solutionMoves: step.task.solution, alsoAccept: step.task.alsoAccept }}
        prompt={step.task.prompt}
        onComplete={() => setSolved((s) => ({ ...s, [idx]: true }))}
        side={header}
      />
    )
  }
  const turn = sideOf(new Chess(step.fen).turn())
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="mx-auto w-full max-w-[min(100%,calc(100vh-11rem))]">
        <ChessBoard key={`${lesson.id}-${idx}`} fen={step.fen} orientation={turn} turnColor={turn} autoShapes={shapes} />
      </div>
      <aside>{header}</aside>
    </div>
  )
}
