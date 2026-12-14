import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Square } from 'chess.js'
import { ChessBoard, type BoardShape } from '../components/board/ChessBoard'
import { PromotionDialog } from '../components/board/PromotionDialog'
import { MoveList } from '../components/MoveList'
import { Button, Panel, Toggle } from '../components/ui'
import { useChessGame } from '../hooks/useChessGame'
import { availableCaptures, colorOf, describeStatus, hangingPieces, isPromotionMove, pieceName } from '../lib/chess/logic'
import type { PromotionPiece, Side } from '../lib/chess/types'
import { SAMPLE_GAMES, SAMPLE_POSITIONS } from '../lib/chess/samples'
import { isSoundEnabled, playSound, setSoundEnabled } from '../lib/audio/sounds'
import { importGame } from '../db/games'
import { startAnalysis } from '../lib/analysis/jobs'
import { navigate } from '../lib/router'

/** Milestone 1 sandbox: interactive analysis board with FEN/PGN I/O, arrows and overlays. */
export function BoardLab() {
  const game = useChessGame()
  const [orientation, setOrientation] = useState<Side>('white')
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null)
  const [syncToken, setSyncToken] = useState(0)
  const [showThreats, setShowThreats] = useState(false)
  const [showHanging, setShowHanging] = useState(false)
  const [userShapes, setUserShapes] = useState<BoardShape[]>([])
  const [boardApi, setBoardApi] = useState<{ setShapes: (s: BoardShape[]) => void } | null>(null)
  const [sound, setSound] = useState(isSoundEnabled())
  const [fenInput, setFenInput] = useState('')
  const [pgnInput, setPgnInput] = useState('')
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null)

  const flash = (kind: 'error' | 'ok', text: string) => {
    setMessage({ kind, text })
    if (kind === 'error') playSound('illegal')
  }

  const onMove = useCallback(
    (from: Square, to: Square) => {
      if (isPromotionMove(game.chess, from, to)) {
        setPendingPromotion({ from, to })
        return
      }
      if (!game.move({ from, to })) setSyncToken((t) => t + 1)
    },
    [game],
  )

  const pickPromotion = (p: PromotionPiece) => {
    if (pendingPromotion) game.move({ ...pendingPromotion, promotion: p })
    setPendingPromotion(null)
  }
  const cancelPromotion = () => {
    setPendingPromotion(null)
    setSyncToken((t) => t + 1) // snap the pawn back
  }

  const autoShapes = useMemo<BoardShape[]>(() => {
    const shapes: BoardShape[] = []
    if (showThreats) for (const m of availableCaptures(game.chess)) shapes.push({ orig: m.from, dest: m.to, brush: 'red' })
    if (showHanging) for (const h of hangingPieces(game.chess)) shapes.push({ orig: h.square, brush: h.color === game.chess.turn() ? 'yellow' : 'blue' })
    return shapes
  }, [game.chess, showThreats, showHanging])

  const hanging = useMemo(() => (showHanging ? hangingPieces(game.chess) : []), [game.chess, showHanging])

  // Keyboard navigation: ← → Home End, F to flip.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing =
        t.isContentEditable ||
        t.tagName === 'TEXTAREA' ||
        t.tagName === 'SELECT' ||
        (t instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit'].includes(t.type))
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowLeft') game.goTo(game.ply - 1)
      else if (e.key === 'ArrowRight') game.goTo(game.ply + 1)
      else if (e.key === 'Home') game.goTo(0)
      else if (e.key === 'End') game.goTo(game.record.moves.length)
      else if (e.key === 'f' || e.key === 'F') setOrientation((o) => (o === 'white' ? 'black' : 'white'))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [game])

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      flash('ok', `${what} copied to clipboard`)
    } catch {
      flash('error', 'Clipboard unavailable — select and copy manually')
    }
  }

  const loadFen = (fen: string) => {
    const err = game.loadFen(fen)
    if (err) return flash('error', err.startsWith('Invalid FEN') ? err : `Invalid FEN: ${err}`)
    flash('ok', 'Position loaded')
    setFenInput('')
  }
  const loadPgn = (pgn: string) => {
    const err = game.loadPgn(pgn)
    if (err) return flash('error', err)
    flash('ok', 'Game loaded — use ← → to step through')
    setPgnInput('')
  }

  const reviewGame = async () => {
    try {
      const g = await importGame({ pgn: game.pgn(), userColor: colorOf(orientation), source: 'board' })
      startAnalysis(g.id)
      navigate(`/review/${g.id}`)
    } catch (e) {
      flash('error', (e as Error).message)
    }
  }

  const gameOver = game.status.kind !== 'playing'
  const total = game.record.moves.length
  const headers = game.record.headers

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {/* Board column */}
      <div className="flex flex-col gap-3">
        {(headers.White || headers.Black) && (
          <div className="text-sm text-stone-400">
            <span className="font-semibold text-stone-200">{headers.White ?? '?'}</span> vs{' '}
            <span className="font-semibold text-stone-200">{headers.Black ?? '?'}</span>
            {headers.Opening && <span> · {headers.ECO ? `${headers.ECO}: ` : ''}{headers.Opening}</span>}
            {headers.Result && <span> · {headers.Result}</span>}
          </div>
        )}
        <div className="relative mx-auto w-full max-w-[min(100%,calc(100vh-12rem))]">
          <ChessBoard
            fen={game.fen}
            orientation={orientation}
            turnColor={game.turn}
            movableColor={gameOver ? undefined : game.turn}
            dests={game.dests}
            lastMove={game.lastMove}
            check={game.check}
            autoShapes={autoShapes}
            syncToken={syncToken}
            onMove={onMove}
            onShapesChange={setUserShapes}
            onReady={setBoardApi}
          />
          {pendingPromotion && <PromotionDialog color={game.turn} onPick={pickPromotion} onCancel={cancelPromotion} />}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            data-testid="status"
            className={`rounded-md px-3 py-1.5 text-sm font-semibold ${gameOver ? 'bg-amber-700/40 text-amber-200' : game.status.kind === 'playing' && game.status.inCheck ? 'bg-red-900/50 text-red-200' : 'bg-stone-800 text-stone-200'}`}
          >
            {describeStatus(game.status)}
          </p>
          <div className="flex gap-1" aria-label="Move navigation">
            <Button variant="ghost" onClick={() => game.goTo(0)} disabled={game.ply === 0} title="Start (Home)">⏮</Button>
            <Button variant="ghost" onClick={() => game.goTo(game.ply - 1)} disabled={game.ply === 0} title="Back (←)">◀</Button>
            <span className="px-2 py-1.5 text-sm text-stone-400 tabular-nums">{game.ply}/{total}</span>
            <Button variant="ghost" onClick={() => game.goTo(game.ply + 1)} disabled={game.ply === total} title="Forward (→)">▶</Button>
            <Button variant="ghost" onClick={() => game.goTo(total)} disabled={game.ply === total} title="End (End)">⏭</Button>
          </div>
          <div className="flex gap-1">
            <Button onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} title="Flip board (F)">⇅ Flip</Button>
            <Button onClick={game.undo} disabled={game.ply === 0}>Undo</Button>
            <Button onClick={() => { game.reset(); setMessage(null) }}>New</Button>
            <Button variant="primary" disabled={total < 2} onClick={reviewGame} title="Analyse this game with Stockfish (you play the side at the bottom)">Review game</Button>
          </div>
        </div>

        {message && (
          <p role="status" className={`rounded-md px-3 py-2 text-sm ${message.kind === 'error' ? 'bg-red-950 text-red-300' : 'bg-emerald-950 text-emerald-300'}`}>
            {message.text}
          </p>
        )}
      </div>

      {/* Side panel */}
      <aside className="flex flex-col gap-4">
        <Panel title="Moves">
          <div className="max-h-64 overflow-y-auto" data-testid="move-list" data-scroll-container>
            <MoveList moves={game.record.moves} ply={game.ply} startsWithBlack={game.record.startFen.split(' ')[1] === 'b'} onSelect={game.goTo} />
          </div>
        </Panel>

        <Panel
          title="Arrows & overlays"
          actions={<Button variant="ghost" className="!px-2 !py-0.5 text-xs" disabled={userShapes.length === 0} onClick={() => { boardApi?.setShapes([]); setUserShapes([]) }}>Clear arrows</Button>}
        >
          <div className="space-y-2 p-3">
            <p className="text-xs leading-relaxed text-stone-400">
              Right-click + drag to draw arrows, right-click a square for a circle. Hold <kbd>Shift</kbd> for red, <kbd>Alt</kbd> for blue, both for yellow.
            </p>
            <Toggle checked={showThreats} onChange={setShowThreats} label="Show available captures (red)" />
            <Toggle checked={showHanging} onChange={setShowHanging} label="Circle undefended attacked pieces" />
            {showHanging && hanging.length > 0 && (
              <ul className="ml-6 list-disc text-xs text-stone-400">
                {hanging.map((h) => (
                  <li key={h.square}>{h.color === 'w' ? 'White' : 'Black'} {pieceName(h.type).toLowerCase()} on {h.square} is undefended</li>
                ))}
              </ul>
            )}
            <Toggle checked={sound} onChange={(v) => { setSoundEnabled(v); setSound(v); if (v) playSound('success') }} label="Sound effects" />
          </div>
        </Panel>

        <Panel title="Position (FEN)" actions={<Button variant="ghost" className="!px-2 !py-0.5 text-xs" onClick={() => copy(game.fen, 'FEN')}>Copy</Button>}>
          <div className="space-y-2 p-3">
            <code data-testid="fen" className="block rounded bg-stone-950 p-2 text-xs break-all text-stone-300">{game.fen}</code>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); loadFen(fenInput) }}>
              <input
                aria-label="FEN to load"
                value={fenInput}
                onChange={(e) => setFenInput(e.target.value)}
                placeholder="Paste a FEN…"
                className="min-w-0 flex-1 rounded-md border border-stone-700 bg-stone-950 px-2 py-1 text-xs"
              />
              <Button type="submit" variant="primary" disabled={!fenInput.trim()}>Load</Button>
            </form>
            <select
              aria-label="Sample positions"
              className="w-full rounded-md border border-stone-700 bg-stone-950 px-2 py-1 text-xs"
              value=""
              onChange={(e) => e.target.value && loadFen(e.target.value)}
            >
              <option value="">Sample positions…</option>
              {SAMPLE_POSITIONS.map((p) => <option key={p.name} value={p.fen}>{p.name}</option>)}
            </select>
          </div>
        </Panel>

        <Panel title="Game (PGN)" actions={<Button variant="ghost" className="!px-2 !py-0.5 text-xs" onClick={() => copy(game.pgn(), 'PGN')}>Copy</Button>}>
          <div className="space-y-2 p-3">
            <textarea
              aria-label="PGN to load"
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              placeholder="Paste a PGN…"
              rows={4}
              className="w-full rounded-md border border-stone-700 bg-stone-950 p-2 font-mono text-xs"
            />
            <div className="flex gap-2">
              <Button variant="primary" disabled={!pgnInput.trim()} onClick={() => loadPgn(pgnInput)}>Load PGN</Button>
              <select
                aria-label="Sample games"
                className="min-w-0 flex-1 rounded-md border border-stone-700 bg-stone-950 px-2 py-1 text-xs"
                value=""
                onChange={(e) => e.target.value && loadPgn(SAMPLE_GAMES[Number(e.target.value) - 1].pgn)}
              >
                <option value="">Sample games…</option>
                {SAMPLE_GAMES.map((g, i) => <option key={g.name} value={i + 1}>{g.name}</option>)}
              </select>
            </div>
          </div>
        </Panel>
      </aside>
    </div>
  )
}
