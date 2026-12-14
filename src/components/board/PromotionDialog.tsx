import type { PromotionPiece, Side } from '../../lib/chess/types'

const PIECES: { p: PromotionPiece; label: string }[] = [
  { p: 'q', label: 'Queen' },
  { p: 'r', label: 'Rook' },
  { p: 'b', label: 'Bishop' },
  { p: 'n', label: 'Knight' },
]

const ROLE: Record<PromotionPiece, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }

/** Overlay shown over the board when a pawn reaches the last rank. Uses chessground's piece art. */
export function PromotionDialog({
  color,
  onPick,
  onCancel,
}: {
  color: Side
  onPick: (p: PromotionPiece) => void
  onCancel: () => void
}) {
  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center bg-black/60"
      onClick={onCancel}
      role="dialog"
      aria-label="Choose promotion piece"
    >
      <div className="cg-wrap flex gap-2 rounded-lg bg-stone-800 p-3 shadow-xl" style={{ display: 'flex', width: 'auto', height: 'auto' }}>
        {PIECES.map(({ p, label }) => (
          <button
            key={p}
            title={label}
            aria-label={`Promote to ${label}`}
            onClick={(e) => {
              e.stopPropagation()
              onPick(p)
            }}
            className="relative size-16 rounded-md bg-stone-700 hover:bg-emerald-700 focus:outline-2 focus:outline-emerald-400"
          >
            {/* chessground's piece CSS targets <piece> elements, which React doesn't know; inject one. */}
            <span
              className="absolute inset-0 [&>piece]:!size-full"
              dangerouslySetInnerHTML={{ __html: `<piece class="${ROLE[p]} ${color}"></piece>` }}
            />
          </button>
        ))}
      </div>
    </div>
  )
}
