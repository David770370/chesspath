import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Move, type Square } from 'chess.js'
import { ChessBoard, type BoardShape } from '../board/ChessBoard'
import { PromotionDialog } from '../board/PromotionDialog'
import { Button } from '../ui'
import { checkedKingSquare, isPromotionMove, legalDests, parseUci, sideOf } from '../../lib/chess/logic'
import type { PromotionPiece } from '../../lib/chess/types'
import { playSound, soundForMove } from '../../lib/audio/sounds'
import type { EndgameDrill } from '../../lib/endgames/drills'
import { judge } from '../../lib/endgames/verdict'
import { flip, type Score } from '../../engine/uci'
import { getEngine } from '../../engine/engine'
import { formatEval } from '../../lib/analysis/evaluation'
import { playLine } from '../../lib/analysis/coach'

/** Full strength: the drill is only meaningful if the defence is perfect. */
const ENGINE_MS = 1000
const HINT_MS = 700

type Phase =
  | { kind: 'user' }
  | { kind: 'thinking' }
  | { kind: 'failed'; text: string; before: string; played: Move; best: string | null }
  | { kind: 'success'; text: string }

interface Props {
  drill: EndgameDrill
  onResult?: (success: boolean) => void
}

/**
 * Module E: play a drill against Stockfish at full strength. After every move the position is
 * re-evaluated; the moment a win slips to a draw (or a draw to a loss) the drill stops, shows the
 * move that would have kept it as a green arrow, and offers a reset.
 */
export function EndgameTrainer({ drill, onResult }: Props) {
  const [fen, setFen] = useState(drill.fen)
  const [moves, setMoves] = useState<Move[]>([])
  const [phase, setPhase] = useState<Phase>({ kind: 'user' })
  const [evalUser, setEvalUser] = useState<Score | null>(null)
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null)
  const [syncToken, setSyncToken] = useState(0)
  const [hintShown, setHintShown] = useState(false)
  // Best move for each position the user faces (computed while they think), for the failure arrow.
  const hints = useRef(new Map<string, Promise<string | null>>())
  // Bumped on reset/unmount so stale engine answers are ignored.
  const gen = useRef(0)
  const [hintMove, setHintMove] = useState<string | null>(null)

  const chess = useMemo(() => new Chess(fen), [fen])
  const userMoves = moves.filter((m) => m.color === drill.user).length

  const hintFor = useCallback((f: string) => {
    let h = hints.current.get(f)
    if (!h) {
      h = getEngine()
        .analyse(f, { movetime: HINT_MS })
        .then((r) => r.bestmove)
        .catch(() => null)
      hints.current.set(f, h)
    }
    return h
  }, [])

  // Precompute the hint for every position where it's the user's turn.
  useEffect(() => {
    if (phase.kind !== 'user') return
    const g = gen.current
    void hintFor(fen).then((b) => g === gen.current && setHintMove(b))
  }, [fen, phase.kind, hintFor])

  useEffect(() => () => void gen.current++, [])

  const reset = () => {
    gen.current++
    setFen(drill.fen)
    setMoves([])
    setPhase({ kind: 'user' })
    setEvalUser(null)
    setHintShown(false)
    setHintMove(null)
    setPromo(null)
  }

  const retryFromBefore = () => {
    if (phase.kind !== 'failed') return
    gen.current++
    setFen(phase.before)
    setMoves((ms) => ms.slice(0, -1))
    setPhase({ kind: 'user' })
    setHintShown(false)
  }

  const finish = (success: boolean, text: string) => {
    playSound(success ? 'success' : 'illegal')
    setPhase({ kind: 'success', text })
    onResult?.(success)
  }

  const play = async (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (phase.kind !== 'user') return
    const before = fen
    const c = new Chess(before)
    let m: Move
    try {
      m = c.move({ from, to, promotion })
    } catch {
      setSyncToken((t) => t + 1)
      return
    }
    playSound(soundForMove(m, { givesCheck: c.inCheck(), gameOver: c.isGameOver() }))
    const g = gen.current
    setFen(m.after)
    setMoves((ms) => [...ms, m])
    setHintShown(false)
    setHintMove(null)
    const n = userMoves + 1

    const fail = async (text: string) => {
      const best = await hintFor(before)
      if (g !== gen.current) return
      playSound('illegal')
      setPhase({ kind: 'failed', text, before, played: m, best })
      onResult?.(false)
    }

    // Terminal after the user's move?
    if (c.isGameOver()) {
      const v = judge(drill, c, { userMoved: true, userMoves: n })
      if (v.kind === 'fail') return void fail(v.text)
      if (v.kind === 'success') return finish(true, v.text)
    }

    setPhase({ kind: 'thinking' })
    const r = await getEngine().analyse(m.after, { movetime: ENGINE_MS }).catch(() => null)
    if (g !== gen.current || !r) return
    const userScore = flip(r.lines[0]?.score ?? { cp: 0 })
    setEvalUser(userScore)
    const v = judge(drill, c, { userScore, userMoved: true, promoted: Boolean(m.promotion), userMoves: n })
    if (v.kind === 'fail') return void fail(v.text)
    if (v.kind === 'success') return finish(true, v.text)

    // Engine reply.
    const reply = r.bestmove && parseUci(r.bestmove)
    if (!reply) return finish(true, 'The engine has no moves left.')
    await new Promise((res) => setTimeout(res, 250))
    if (g !== gen.current) return
    const em = c.move(reply)
    playSound(soundForMove(em, { givesCheck: c.inCheck(), gameOver: c.isGameOver() }))
    setFen(em.after)
    setMoves((ms) => [...ms, em])
    const v2 = judge(drill, c, { userMoved: false, userMoves: n })
    if (v2.kind === 'fail') {
      playSound('illegal')
      setPhase({ kind: 'failed', text: v2.text, before, played: m, best: await hintFor(before) })
      onResult?.(false)
      return
    }
    if (v2.kind === 'success') return finish(true, v2.text)
    setPhase({ kind: 'user' })
  }

  const onMove = (from: Square, to: Square) => {
    if (isPromotionMove(chess, from, to)) return setPromo({ from, to })
    void play(from, to)
  }

  // Board view
  let boardFen = fen
  let shapes: BoardShape[] = []
  let lastMove: [Square, Square] | undefined = moves.length ? [moves[moves.length - 1].from, moves[moves.length - 1].to] : undefined
  if (phase.kind === 'failed') {
    boardFen = phase.before
    lastMove = undefined
    shapes = [{ orig: phase.played.from, dest: phase.played.to, brush: 'red' }]
    if (phase.best) shapes.push({ orig: phase.best.slice(0, 2) as Square, dest: phase.best.slice(2, 4) as Square, brush: 'green' })
  } else if (hintShown && hintMove && phase.kind === 'user') {
    shapes = [{ orig: hintMove.slice(0, 2) as Square, dest: hintMove.slice(2, 4) as Square, brush: 'green' }]
  }
  const boardChess = phase.kind === 'failed' ? new Chess(boardFen) : chess
  const canMove = phase.kind === 'user' && chess.turn() === drill.user
  const bestSan = phase.kind === 'failed' && phase.best ? playLine(phase.before, [phase.best]).moves[0]?.san : null

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]" data-testid="endgame-trainer" data-phase={phase.kind} data-fen={fen}>
      <div className="relative mx-auto w-full max-w-[min(100%,calc(100vh-12rem))]">
        <ChessBoard
          fen={boardFen}
          orientation={sideOf(drill.user)}
          turnColor={sideOf(boardChess.turn())}
          movableColor={canMove ? sideOf(drill.user) : undefined}
          dests={canMove ? legalDests(chess) : undefined}
          lastMove={lastMove}
          check={checkedKingSquare(boardChess)}
          autoShapes={shapes}
          syncToken={syncToken}
          onMove={onMove}
        />
        {promo && (
          <PromotionDialog
            color={sideOf(drill.user)}
            onPick={(p) => {
              setPromo(null)
              void play(promo.from, promo.to, p)
            }}
            onCancel={() => {
              setPromo(null)
              setSyncToken((t) => t + 1)
            }}
          />
        )}
      </div>

      <div className="flex flex-col gap-3 text-sm">
        <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-3">
          <div className="text-xs tracking-wider text-stone-500 uppercase">
            Tier {drill.tier} · {drill.goal === 'win' ? `Win as ${sideOf(drill.user)}` : `Hold the draw as ${sideOf(drill.user)}`}
          </div>
          <h2 className="mt-1 text-lg font-semibold">{drill.title}</h2>
          <p className="mt-1 text-stone-300">{drill.intro}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-400">
            {drill.tips.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>

        <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-3" aria-live="polite" data-testid="drill-status">
          {phase.kind === 'failed' ? (
            <div role="alert">
              <p className="font-semibold text-red-300">✗ {phase.text}</p>
              <p className="mt-1 text-stone-300">
                You played <strong className="text-white">{phase.played.san}</strong> (red).
                {bestSan && <> The move that kept it was <strong className="text-emerald-300">{bestSan}</strong> (green arrow).</>}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="primary" onClick={reset}>↻ Restart drill</Button>
                <Button onClick={retryFromBefore}>Try that position again</Button>
              </div>
            </div>
          ) : phase.kind === 'success' ? (
            <div>
              <p className="font-semibold text-emerald-300">✓ {phase.text}</p>
              <Button className="mt-3" onClick={reset}>Play it again</Button>
            </div>
          ) : (
            <>
              <p className="text-stone-300">
                {phase.kind === 'thinking' ? 'Stockfish is thinking…' : 'Your move.'}
                {drill.goal === 'draw' && drill.surviveMoves && <span className="text-stone-500"> Survive {Math.max(0, drill.surviveMoves - userMoves)} more moves.</span>}
              </p>
              {evalUser && <p className="mt-1 text-xs text-stone-500 tabular-nums">Evaluation (you): {formatEval(evalUser)}</p>}
              <div className="mt-3 flex gap-2">
                <Button variant="ghost" disabled={phase.kind !== 'user' || !hintMove} onClick={() => setHintShown(true)}>💡 Hint</Button>
                <Button variant="ghost" onClick={reset} disabled={moves.length === 0}>Restart</Button>
              </div>
            </>
          )}
        </div>

        {moves.length > 0 && (
          <p className="text-xs text-stone-500" data-testid="drill-moves">
            {moves.map((m, i) => (
              <span key={i}>{m.color === 'w' || i === 0 ? `${m.before.split(' ')[5]}${m.color === 'w' ? '.' : '…'} ` : ''}{m.san} </span>
            ))}
          </p>
        )}
      </div>
    </div>
  )
}
