import { useEffect, useRef, type ReactNode } from 'react'
import type { Move } from 'chess.js'

/** Two-column SAN move list; click a move to jump to that position. */
export function MoveList({ moves, ply, startsWithBlack, onSelect, annotate }: {
  moves: Move[]
  /** Optional badge after a move (e.g. Game Review classification), by move index. */
  annotate?: (index: number) => ReactNode
  ply: number
  startsWithBlack: boolean
  onSelect: (ply: number) => void
}) {
  const activeRef = useRef<HTMLButtonElement>(null)
  // Keep the active move visible by scrolling only the list's own scroll container,
  // never the page (scrollIntoView would jump the whole page on mobile).
  useEffect(() => {
    const btn = activeRef.current
    const box = btn?.closest('[data-scroll-container]')
    if (!btn || !box) return
    const b = btn.getBoundingClientRect()
    const c = box.getBoundingClientRect()
    if (b.top < c.top) box.scrollTop -= c.top - b.top
    else if (b.bottom > c.bottom) box.scrollTop += b.bottom - c.bottom
  }, [ply])

  // Pad with a placeholder so a Black-to-move start lines up as "1... e5".
  const cells: (Move | null)[] = startsWithBlack ? [null, ...moves] : [...moves]
  const firstMoveNo = moves[0] ? Number(moves[0].before.split(' ')[5]) || 1 : 1
  const rows = []
  for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2))

  if (moves.length === 0) return <p className="px-3 py-4 text-sm text-stone-500">No moves yet. Drag a piece to start.</p>

  return (
    <ol className="grid grid-cols-[3rem_1fr_1fr] text-sm">
      {rows.map((pair, r) => (
        <li key={r} className="contents">
          <span className="bg-stone-900 px-2 py-1 text-right text-stone-500">{firstMoveNo + r}.</span>
          {pair.map((m, c) => {
            const idx = r * 2 + c - (startsWithBlack ? 1 : 0) // index into moves
            if (!m) return <span key={c} className="px-2 py-1 text-stone-600">…</span>
            const active = idx + 1 === ply
            return (
              <button
                key={c}
                ref={active ? activeRef : undefined}
                onClick={() => onSelect(idx + 1)}
                className={`px-2 py-1 text-left font-medium hover:bg-stone-700 ${active ? 'bg-emerald-800 text-white' : 'text-stone-200'}`}
              >
                {m.san}
                {annotate?.(idx)}
              </button>
            )
          })}
        </li>
      ))}
    </ol>
  )
}
