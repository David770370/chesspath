import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Chess, type Square } from 'chess.js'
import { ChessBoard, type BoardShape } from '../board/ChessBoard'
import { PromotionDialog } from '../board/PromotionDialog'
import { Button } from '../ui'
import { checkedKingSquare, isPromotionMove, legalDests, parseUci, sideOf, toUci } from '../../lib/chess/logic'
import type { PromotionPiece, Side } from '../../lib/chess/types'
import { judgeMove } from '../../lib/puzzles/judge'
import { playSound, soundForMove } from '../../lib/audio/sounds'
import type { ReviewResult } from '../../lib/srs/types'

export interface PlayablePuzzle {
  id: string
  /** Position the solver faces. */
  fen: string
  /** UCI: user, opponent, user… */
  solutionMoves: string[]
  /** Optional opponent move played on screen first (Lichess puzzles). */
  setupFen?: string
  setupMove?: string
  alsoAccept?: string[]
}

export interface PuzzleOutcome extends ReviewResult {
  mistakes: number
}

type Status = 'intro' | 'user' | 'opponent' | 'solved' | 'revealed'

const OPPONENT_DELAY = 450

/**
 * Interactive solver used by reviews, the rated trainer, Woodpecker and lessons.
 * mode 'learn': hints available. mode 'speed' (Woodpecker): no hints, minimal feedback.
 * Remount with `key={puzzle.id}` to load a new puzzle.
 */
export function PuzzlePlayer({
  puzzle,
  mode = 'learn',
  prompt,
  onComplete,
  onNext,
  nextLabel = 'Next',
  autoNextMs,
  side,
}: {
  puzzle: PlayablePuzzle
  mode?: 'learn' | 'speed'
  prompt?: string
  onComplete: (o: PuzzleOutcome) => void
  onNext?: () => void
  nextLabel?: string
  /** Advance automatically this long after a clean solve (Woodpecker flow). */
  autoNextMs?: number
  /** Extra panel content (titles, stats). */
  side?: ReactNode
}) {
  const userColor: Side = sideOf(new Chess(puzzle.fen).turn())
  const hasSetup = Boolean(puzzle.setupFen && puzzle.setupMove)
  const [fen, setFen] = useState(hasSetup ? puzzle.setupFen! : puzzle.fen)
  const [lastMove, setLastMove] = useState<[Square, Square] | undefined>()
  const [ply, setPly] = useState(0)
  const [status, setStatus] = useState<Status>(hasSetup ? 'intro' : 'user')
  const [mistakes, setMistakes] = useState(0)
  const [hintLevel, setHintLevel] = useState(0) // what's drawn now
  const [usedHint, setUsedHint] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'good' | 'bad' | 'info'; text: string } | null>(null)
  const [syncToken, setSyncToken] = useState(0)
  const [pendingPromo, setPendingPromo] = useState<{ from: Square; to: Square } | null>(null)
  const startedAt = useRef(0)
  const reported = useRef(false)
  const timers = useRef<number[]>([])
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms))
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // Play the opponent's setup move so the solver sees what just happened.
  useEffect(() => {
    startedAt.current = performance.now()
    if (!hasSetup) return
    later(() => {
      const c = new Chess(puzzle.setupFen!)
      const m = c.move(parseUci(puzzle.setupMove!)!)
      playSound(soundForMove(m, { givesCheck: c.isCheck(), gameOver: false }))
      setFen(c.fen())
      setLastMove([m.from, m.to])
      setStatus('user')
      startedAt.current = performance.now()
    }, 600)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const chess = useMemo(() => new Chess(fen), [fen])
  const expected = puzzle.solutionMoves[ply]

  const report = useCallback(
    (o: PuzzleOutcome) => {
      if (reported.current) return
      reported.current = true
      onComplete(o)
    },
    [onComplete],
  )

  const finishSolved = (mistakesNow: number) => {
    setStatus('solved')
    playSound('success')
    const clean = mistakesNow === 0 && !usedHint
    setFeedback({ kind: 'good', text: clean ? 'Solved!' : 'Solved — this one will come back for review.' })
    report({ solved: true, firstTry: mistakesNow === 0, usedHint, ms: performance.now() - startedAt.current, mistakes: mistakesNow })
    if (autoNextMs != null && onNext) later(onNext, autoNextMs)
  }

  const submit = (uci: string) => {
    const verdict = judgeMove(fen, puzzle.solutionMoves, ply, uci, puzzle.alsoAccept)
    if (verdict === 'illegal') {
      setSyncToken((t) => t + 1)
      return
    }
    if (verdict === 'wrong') {
      const n = mistakes + 1
      setMistakes(n)
      playSound('illegal')
      setFeedback({ kind: 'bad', text: mode === 'speed' ? 'Not the move — try again.' : 'That’s not it. Look again: checks, captures, threats.' })
      setSyncToken((t) => t + 1)
      return
    }
    const c = new Chess(fen)
    const m = c.move(parseUci(uci)!)
    playSound(soundForMove(m, { givesCheck: c.isCheck(), gameOver: c.isGameOver() }))
    setFen(c.fen())
    setLastMove([m.from, m.to])
    setHintLevel(0)
    const nextPly = ply + 1
    if (nextPly >= puzzle.solutionMoves.length || c.isCheckmate()) {
      finishSolved(mistakes)
      return
    }
    setFeedback({ kind: 'good', text: 'Good move! Keep going…' })
    setStatus('opponent')
    later(() => {
      const reply = parseUci(puzzle.solutionMoves[nextPly])
      let rm
      try {
        rm = reply ? c.move(reply) : null
      } catch {
        rm = null
      }
      if (!rm) {
        // An accepted alternative made the scripted reply impossible: the idea is found.
        finishSolved(mistakes)
        return
      }
      playSound(soundForMove(rm, { givesCheck: c.isCheck(), gameOver: c.isGameOver() }))
      setFen(c.fen())
      setLastMove([rm.from, rm.to])
      setPly(nextPly + 1)
      setStatus('user')
    }, OPPONENT_DELAY)
  }

  const onMove = (from: Square, to: Square) => {
    if (status !== 'user') return
    if (isPromotionMove(chess, from, to)) {
      setPendingPromo({ from, to })
      return
    }
    submit(toUci({ from, to }))
  }

  const reveal = () => {
    if (status === 'solved' || status === 'revealed') return
    setStatus('revealed')
    setFeedback({ kind: 'info', text: 'Here’s the solution. This one will come back for review.' })
    report({ solved: false, firstTry: false, usedHint: true, ms: performance.now() - startedAt.current, mistakes: mistakes + 1 })
    const c = new Chess(fen)
    puzzle.solutionMoves.slice(ply).forEach((uci, i) => {
      later(() => {
        const m = c.move(parseUci(uci)!)
        playSound(soundForMove(m, { givesCheck: c.isCheck(), gameOver: c.isGameOver() }))
        setFen(c.fen())
        setLastMove([m.from, m.to])
      }, 500 + i * 700)
    })
  }

  const hint = () => {
    const level = Math.min(2, hintLevel + 1)
    setHintLevel(level)
    setUsedHint(true)
    setFeedback({ kind: 'info', text: level === 1 ? 'Hint: this piece is the key.' : 'Hint: here’s the move.' })
  }

  const shapes = useMemo<BoardShape[]>(() => {
    if (hintLevel === 0 || !expected || status !== 'user') return []
    const from = expected.slice(0, 2) as Square
    const to = expected.slice(2, 4) as Square
    return hintLevel === 1 ? [{ orig: from, brush: 'green' }] : [{ orig: from, dest: to, brush: 'green' }]
  }, [hintLevel, expected, status])

  const done = status === 'solved' || status === 'revealed'
  const turnText = `${userColor === 'white' ? 'White' : 'Black'} to move`

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]" data-testid="puzzle-player" data-puzzle-id={puzzle.id} data-status={status}>
      <div className="relative mx-auto w-full max-w-[min(100%,calc(100vh-11rem))]">
        <ChessBoard
          fen={fen}
          orientation={userColor}
          turnColor={sideOf(chess.turn())}
          movableColor={status === 'user' ? userColor : undefined}
          dests={status === 'user' ? legalDests(chess) : undefined}
          lastMove={lastMove}
          check={checkedKingSquare(chess)}
          autoShapes={shapes}
          syncToken={syncToken}
          onMove={onMove}
        />
        {pendingPromo && (
          <PromotionDialog
            color={userColor}
            onPick={(p: PromotionPiece) => {
              const pp = pendingPromo
              setPendingPromo(null)
              submit(toUci({ ...pp, promotion: p }))
            }}
            onCancel={() => {
              setPendingPromo(null)
              setSyncToken((t) => t + 1)
            }}
          />
        )}
      </div>
      <aside className="flex flex-col gap-3">
        {side}
        <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-4">
          <div className="flex items-center gap-2">
            <span className={`size-4 rounded-full border border-stone-500 ${userColor === 'white' ? 'bg-white' : 'bg-black'}`} />
            <p className="font-semibold" data-testid="puzzle-turn">{turnText}</p>
          </div>
          <p className="mt-1 text-sm text-stone-400">{prompt ?? (status === 'intro' ? 'Watch your opponent’s move…' : 'Find the best move.')}</p>
          {feedback && (
            <p
              role="status"
              data-testid="puzzle-feedback"
              className={`mt-3 rounded-md px-3 py-2 text-sm font-medium ${feedback.kind === 'good' ? 'bg-emerald-950 text-emerald-300' : feedback.kind === 'bad' ? 'bg-red-950 text-red-300' : 'bg-stone-800 text-stone-300'}`}
            >
              {feedback.kind === 'good' ? '✓ ' : feedback.kind === 'bad' ? '✗ ' : ''}
              {feedback.text}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {!done && mode === 'learn' && (
              <Button onClick={hint} disabled={status !== 'user' || hintLevel >= 2}>💡 Hint</Button>
            )}
            {!done && (
              <Button variant="ghost" onClick={reveal} disabled={status === 'intro'}>
                {mode === 'speed' ? 'Skip (show)' : 'Show solution'}
              </Button>
            )}
            {done && onNext && autoNextMs == null && (
              <Button variant="primary" onClick={onNext} autoFocus>{nextLabel} →</Button>
            )}
            {done && onNext && autoNextMs != null && status === 'revealed' && (
              <Button variant="primary" onClick={onNext} autoFocus>{nextLabel} →</Button>
            )}
          </div>
        </div>
      </aside>
    </div>
  )
}
