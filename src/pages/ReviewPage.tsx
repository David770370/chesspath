import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Chess, type Color, type Move, type Square } from 'chess.js'
import { db, type GameRow } from '../db/db'
import { importGame } from '../db/games'
import { ChessBoard, type BoardShape } from '../components/board/ChessBoard'
import { PromotionDialog } from '../components/board/PromotionDialog'
import { MoveList } from '../components/MoveList'
import { RichText } from '../components/lesson/LessonPlayer'
import { Button, Panel } from '../components/ui'
import { navigate } from '../lib/router'
import { checkedKingSquare, isPromotionMove, legalDests, recordFromPgn, sideOf, toUci } from '../lib/chess/logic'
import type { PromotionPiece } from '../lib/chess/types'
import { SAMPLE_GAMES } from '../lib/chess/samples'
import { playSound, soundForMove } from '../lib/audio/sounds'
import { CLASSIFICATIONS, classifyMove, type Classification } from '../lib/analysis/classify'
import { cappedCp, formatEval, winPercent, winPercentOf } from '../lib/analysis/evaluation'
import { evalSeries, keyMoments, type GameAnalysis, type PlyAnalysis } from '../lib/analysis/review'
import { playLine } from '../lib/analysis/coach'
import { cancelAnalysis, startAnalysis, useAnalysisJob } from '../lib/analysis/jobs'
import { flip, type Score } from '../engine/uci'
import { getEngine } from '../engine/engine'

const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)}%`)
const colorName = (c: Color) => (c === 'w' ? 'White' : 'Black')
const moveLabel = (p: { ply: number; color: Color; san: string }) => `${Math.floor(p.ply / 2) + 1}${p.color === 'w' ? '.' : '…'} ${p.san}`

// ───────────────────────── List / import ─────────────────────────

export function ReviewListPage() {
  const games = useLiveQuery(() => db.games.orderBy('createdAt').reverse().toArray())
  const [pgn, setPgn] = useState('')
  const [userColor, setUserColor] = useState<Color>('w')
  const [error, setError] = useState<string | null>(null)

  const submit = async (text: string, color: Color) => {
    setError(null)
    try {
      const g = await importGame({ pgn: text, userColor: color })
      startAnalysis(g.id)
      navigate(`/review/${g.id}`)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-bold">Game Review</h1>
          <p className="mt-1 text-sm text-stone-400">
            Stockfish checks every move, the coach explains what went wrong in plain English, and your worst mistakes become puzzles in tomorrow’s warm-up.
          </p>
        </div>
        <Panel title="Your games">
          {!games ? (
            <p className="p-4 text-sm text-stone-500">Loading…</p>
          ) : games.length === 0 ? (
            <p className="p-4 text-sm text-stone-500">No games yet. Paste a PGN to review your first game.</p>
          ) : (
            <ul className="divide-y divide-stone-800" data-testid="game-list">
              {games.map((g) => <GameListItem key={g.id} game={g} />)}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Import a game">
        <form
          className="flex flex-col gap-3 p-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(pgn, userColor)
          }}
        >
          <textarea
            aria-label="PGN"
            value={pgn}
            onChange={(e) => setPgn(e.target.value)}
            rows={9}
            placeholder={'Paste a PGN, e.g.\n[White "Me"]\n[Black "Friend"]\n\n1. e4 e5 2. Nf3 …'}
            className="w-full rounded-md border border-stone-700 bg-stone-950 p-2 font-mono text-xs"
          />
          <fieldset className="flex items-center gap-3 text-sm">
            <legend className="sr-only">Which side did you play?</legend>
            <span className="text-stone-400">I played</span>
            {(['w', 'b'] as Color[]).map((c) => (
              <label key={c} className="flex items-center gap-1">
                <input type="radio" name="userColor" className="accent-emerald-500" checked={userColor === c} onChange={() => setUserColor(c)} />
                {colorName(c)}
              </label>
            ))}
          </fieldset>
          {error && <p role="alert" className="rounded-md bg-red-950 px-2 py-1 text-sm text-red-300">{error}</p>}
          <Button type="submit" variant="primary" disabled={!pgn.trim()}>Import &amp; analyse</Button>
          <div className="border-t border-stone-800 pt-3 text-xs text-stone-500">
            Or try a sample:
            <div className="mt-2 flex flex-wrap gap-2">
              {SAMPLE_GAMES.map((s) => (
                <Button key={s.name} type="button" className="!text-xs" onClick={() => void submit(s.pgn, s.pgn.includes('Trap') ? 'b' : 'w')}>
                  {s.name.split('—')[0].trim()}
                </Button>
              ))}
            </div>
          </div>
        </form>
      </Panel>
    </div>
  )
}

function GameListItem({ game }: { game: GameRow }) {
  const job = useAnalysisJob(game.id)
  const a = game.analysis
  const blunders = a ? keyMoments(a, game.userColor).length : 0
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <a href={`#/review/${game.id}`} className="min-w-0 flex-1 hover:underline">
        <div className="truncate text-sm font-medium">
          {game.white} vs {game.black} <span className="text-stone-500">· {game.result}</span>
        </div>
        <div className="truncate text-xs text-stone-500">
          {new Date(game.createdAt).toLocaleDateString()} · you were {colorName(game.userColor)} · {Math.ceil(game.plies / 2)} moves
          {a?.opening && ` · ${a.opening.eco} ${a.opening.name}`}
        </div>
      </a>
      <div className="text-right text-xs tabular-nums">
        {job?.running ? (
          <span className="text-stone-400">Analysing {job.total ? Math.round((job.done / job.total) * 100) : 0}%</span>
        ) : a ? (
          <>
            <div className="text-sm font-semibold">{pct(a.accuracy[game.userColor].overall)}</div>
            <div className="text-stone-500">{blunders} key moment{blunders === 1 ? '' : 's'}</div>
          </>
        ) : (
          <span className="text-stone-500">Not analysed</span>
        )}
      </div>
      <Button variant="ghost" className="!px-2 text-xs" title="Delete game" aria-label={`Delete game ${game.white} vs ${game.black}`} onClick={() => void db.games.delete(game.id)}>✕</Button>
    </li>
  )
}

// ───────────────────────── Single game ─────────────────────────

export function ReviewGameRoute({ id }: { id: string }) {
  const game = useLiveQuery(async () => (await db.games.get(id)) ?? null, [id])
  const job = useAnalysisJob(id)
  if (game === undefined || (game && game.id !== id)) return <p className="p-6 text-stone-400">Loading…</p>
  if (game === null) return <p className="p-6">Game not found. <a className="underline" href="#/review">Back to your games</a></p>
  if (!game.analysis) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <h1 className="text-xl font-bold">{game.white} vs {game.black}</h1>
        {job?.error ? (
          <>
            <p role="alert" className="mt-4 text-red-300">Analysis failed: {job.error}</p>
            <Button className="mt-3" variant="primary" onClick={() => startAnalysis(id)}>Try again</Button>
          </>
        ) : job?.running ? (
          <div className="mt-4" data-testid="analysis-progress">
            <p className="text-sm text-stone-300">Stockfish is checking every move… {job.total ? `${job.done}/${job.total} positions` : 'starting engine'}</p>
            <div className="mt-2 h-2 overflow-hidden rounded bg-stone-800">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${job.total ? (job.done / job.total) * 100 : 2}%` }} />
            </div>
            <Button className="mt-3" variant="ghost" onClick={() => cancelAnalysis(id)}>Cancel</Button>
          </div>
        ) : (
          <>
            <p className="mt-4 text-sm text-stone-400">This game hasn’t been analysed yet.</p>
            <Button className="mt-3" variant="primary" onClick={() => startAnalysis(id)}>Analyse with Stockfish</Button>
          </>
        )}
      </div>
    )
  }
  return <GameReview key={game.id + game.analysis.analyzedAt} game={game} analysis={game.analysis} />
}

type Mode =
  | { kind: 'view' }
  | { kind: 'retry'; fen: string; lastMove?: [Square, Square]; attempts: number; feedback?: { ok: boolean; text: string }; checking?: boolean; done?: boolean }
  | { kind: 'line'; label: string; base: string; moves: Move[]; idx: number }

function GameReview({ game, analysis }: { game: GameRow; analysis: GameAnalysis }) {
  const record = useMemo(() => recordFromPgn(game.pgn), [game.pgn])
  const total = record.moves.length
  const user = game.userColor
  const [ply, setPly] = useState(0)
  const [orientation, setOrientation] = useState(sideOf(user))
  const [mode, setMode] = useState<Mode>({ kind: 'view' })
  const [revealed, setRevealed] = useState<number[]>([])
  const [syncToken, setSyncToken] = useState(0)
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null)

  const sel: PlyAnalysis | null = ply > 0 ? analysis.plies[ply - 1] : null
  const severe = sel ? CLASSIFICATIONS[sel.classification].severity > 0 : false
  const isRevealed = sel ? !severe || revealed.includes(sel.ply) : false
  const moments = useMemo(() => keyMoments(analysis, user), [analysis, user])
  const series = useMemo(() => evalSeries(analysis), [analysis])

  const goTo = (p: number) => {
    setMode({ kind: 'view' })
    setPromo(null)
    setPly(Math.max(0, Math.min(total, p)))
  }
  const nextMoment = moments.find((m) => m.ply + 1 > ply) ?? moments[0]
  const reveal = () => sel && setRevealed((r) => (r.includes(sel.ply) ? r : [...r, sel.ply]))

  // Keyboard: ← → Home End (view mode only), F flips.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'f' || e.key === 'F') setOrientation((o) => (o === 'white' ? 'black' : 'white'))
      else if (mode.kind !== 'view') return
      else if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1))
      else if (e.key === 'ArrowRight') setPly((p) => Math.min(total, p + 1))
      else if (e.key === 'Home') setPly(0)
      else if (e.key === 'End') setPly(total)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode.kind, total])

  // Animate a line (refutation / best line) one move at a time.
  useEffect(() => {
    if (mode.kind !== 'line' || mode.idx >= mode.moves.length) return
    const t = setTimeout(() => {
      const m = mode.moves[mode.idx]
      const c = new Chess(m.after)
      playSound(soundForMove(m, { givesCheck: c.inCheck(), gameOver: c.isGameOver() }))
      setMode({ ...mode, idx: mode.idx + 1 })
    }, mode.idx === 0 ? 400 : 900)
    return () => clearTimeout(t)
  }, [mode])

  // ── Board state per mode ──
  let boardFen: string
  let lastMove: [Square, Square] | undefined
  let shapes: BoardShape[] = []
  let movable = false
  if (mode.kind === 'retry' && sel) {
    boardFen = mode.fen
    lastMove = mode.lastMove
    movable = !mode.done && !mode.checking
    if (mode.done) shapes = arrow(sel.best, 'green')
  } else if (mode.kind === 'line') {
    boardFen = mode.idx === 0 ? mode.base : mode.moves[mode.idx - 1].after
    const m = mode.moves[mode.idx - 1]
    lastMove = m ? [m.from, m.to] : undefined
    const next = mode.moves[mode.idx]
    if (next) shapes = [{ orig: next.from, dest: next.to, brush: 'blue' }]
  } else {
    boardFen = ply === 0 ? record.startFen : record.moves[ply - 1].after
    const m = record.moves[ply - 1]
    lastMove = m ? [m.from, m.to] : undefined
    if (sel) {
      shapes = sel.note.shapes.filter((s) => isRevealed || s.brush !== 'green')
      if (isRevealed && severe && !shapes.some((s) => s.brush === 'green')) shapes = [...shapes, ...arrow(sel.best, 'green')]
    }
  }
  const boardChess = useMemo(() => new Chess(boardFen), [boardFen])
  const turn = boardChess.turn()

  const startRetry = () => sel && (setMode({ kind: 'retry', fen: sel.fenBefore, attempts: 0 }), setPromo(null))
  const showLine = (label: string, base: string, uci: string[]) => {
    const moves = playLine(base, uci, 5).moves
    if (moves.length) setMode({ kind: 'line', label, base, moves, idx: 0 })
  }

  const attempt = async (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (mode.kind !== 'retry' || !sel) return
    const chess = new Chess(sel.fenBefore)
    let m: Move
    try {
      m = chess.move({ from, to, promotion })
    } catch {
      setSyncToken((t) => t + 1)
      return
    }
    playSound(soundForMove(m, { givesCheck: chess.inCheck(), gameOver: chess.isGameOver() }))
    const uci = toUci(m)
    const moved = { fen: m.after, lastMove: [m.from, m.to] as [Square, Square] }
    const near = sel.second && sel.second.score.mate === undefined && sel.bestScore.mate === undefined && cappedCp(sel.bestScore) - cappedCp(sel.second.score) <= 30
    const succeed = (text: string) => {
      playSound('success')
      reveal()
      setMode({ ...mode, ...moved, done: true, feedback: { ok: true, text } })
    }
    const fail = (text: string) => {
      playSound('illegal')
      setMode({ ...mode, ...moved, attempts: mode.attempts + 1, feedback: { ok: false, text } })
      setTimeout(() => setMode((cur) => (cur.kind === 'retry' && !cur.done ? { ...cur, fen: sel.fenBefore, lastMove: undefined } : cur)), 900)
    }
    if (uci === sel.best || chess.isCheckmate()) return succeed('Correct — that’s the engine’s best move!')
    if (near && uci === sel.second?.uci) return succeed('Correct — that’s as good as the engine’s choice.')
    if (uci === sel.uci) return fail('That’s the move you played in the game. Look for something better.')
    // Any other move: ask Stockfish whether it is close enough to the best one.
    setMode({ ...mode, ...moved, checking: true, feedback: undefined })
    const r = await getEngine().analyse(m.after, { depth: Math.min(analysis.depth, 12) })
    const score = flip(r.lines[0]?.score ?? { cp: 0 })
    const { classification } = classifyMove({ inBook: false, played: uci, bestMove: sel.best, bestScore: sel.bestScore, playedScore: score })
    setMode((cur) => (cur.kind === 'retry' ? { ...cur, checking: false } : cur))
    if (CLASSIFICATIONS[classification].severity === 0) succeed(`Good — ${m.san} works too (${formatEval(score)}).`)
    else fail(`${m.san} is still ${CLASSIFICATIONS[classification].label === 'Inaccuracy' ? 'an' : 'a'} ${CLASSIFICATIONS[classification].label.toLowerCase()}. Try again.`)
  }

  const onBoardMove = (from: Square, to: Square) => {
    if (isPromotionMove(boardChess, from, to)) return setPromo({ from, to })
    void attempt(from, to)
  }

  const evalNow = mode.kind === 'view' ? (sel ? sel.evalAfter : analysis.plies[0]?.evalBefore ?? { cp: 0 }) : null
  const acc = analysis.accuracy

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_24rem]" data-testid="game-review">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-stone-400">
          <div>
            <a href="#/review" className="text-stone-500 hover:underline">← Games</a>{' '}
            <span className="font-semibold text-stone-200">{game.white}</span> vs <span className="font-semibold text-stone-200">{game.black}</span> · {game.result}
          </div>
          {mode.kind === 'line' && <span className="text-sky-300">{mode.label}</span>}
          {mode.kind === 'retry' && <span className="text-amber-300">Retry: find a better move for {colorName(sel!.color)}</span>}
        </div>
        <div className="mx-auto flex w-full max-w-[min(100%,calc(100vh-14rem))] gap-2">
          <EvalBar score={evalNow} orientation={orientation} />
          <div className="relative min-w-0 flex-1">
            <ChessBoard
              fen={boardFen}
              orientation={orientation}
              turnColor={sideOf(turn)}
              movableColor={movable ? sideOf(turn) : undefined}
              dests={movable ? legalDests(boardChess) : undefined}
              lastMove={lastMove}
              check={checkedKingSquare(boardChess)}
              autoShapes={shapes}
              syncToken={syncToken}
              onMove={onBoardMove}
            />
            {promo && (
              <PromotionDialog
                color={sideOf(turn)}
                onPick={(p) => {
                  setPromo(null)
                  void attempt(promo.from, promo.to, p)
                }}
                onCancel={() => {
                  setPromo(null)
                  setSyncToken((t) => t + 1)
                }}
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1">
            <Button variant="ghost" onClick={() => goTo(0)} disabled={ply === 0 && mode.kind === 'view'} title="Start (Home)">⏮</Button>
            <Button variant="ghost" onClick={() => goTo(ply - 1)} disabled={ply === 0} title="Back (←)">◀</Button>
            <span className="self-center px-2 text-sm text-stone-400 tabular-nums">{ply}/{total}</span>
            <Button variant="ghost" onClick={() => goTo(ply + 1)} disabled={ply === total} title="Forward (→)">▶</Button>
            <Button variant="ghost" onClick={() => goTo(total)} disabled={ply === total} title="End (End)">⏭</Button>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} title="Flip board (F)">⇅</Button>
            <Button variant="primary" disabled={!nextMoment} onClick={() => nextMoment && goTo(nextMoment.ply + 1)} title="Jump to your next mistake">
              Next key moment{moments.length ? ` (${moments.length})` : ''} →
            </Button>
          </div>
        </div>

        <EvalGraph series={series} analysis={analysis} ply={ply} user={user} onSelect={goTo} />
      </div>

      <div className="flex flex-col gap-4">
        <Panel title="Coach">
          <div className="p-3 text-sm" data-testid="coach">
            {!sel ? (
              <p className="text-stone-400">
                Step through the game with ← → or jump straight to your mistakes with <strong className="text-stone-200">Next key moment</strong>.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <ClassBadge c={sel.classification} />
                  <span className="font-semibold">{moveLabel(sel)}</span>
                  <span className="ml-auto text-xs text-stone-500 tabular-nums">{formatEval(sel.evalBefore)} → {formatEval(sel.evalAfter)}</span>
                </div>
                <p className="mt-2 leading-relaxed text-stone-300" data-testid="coach-text"><RichText text={sel.note.text} /></p>
                {sel.note.solutionText && isRevealed && (
                  <p className="mt-2 rounded-md bg-emerald-950/60 px-2 py-1.5 leading-relaxed text-emerald-200" data-testid="coach-solution"><RichText text={sel.note.solutionText} /></p>
                )}
                {mode.kind === 'retry' && (
                  <div className="mt-3 rounded-md border border-stone-700 p-2" aria-live="polite">
                    {mode.checking ? (
                      <p className="text-stone-400">Checking your move…</p>
                    ) : mode.feedback ? (
                      <p className={mode.feedback.ok ? 'text-emerald-300' : 'text-red-300'} data-testid="retry-feedback">{mode.feedback.text}</p>
                    ) : (
                      <p className="text-stone-400">Make a move on the board. The best move stays hidden until you find it or give up.</p>
                    )}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {severe && mode.kind !== 'retry' && <Button variant="primary" onClick={startRetry}>↻ Retry move</Button>}
                  {mode.kind === 'retry' && !mode.done && (
                    <>
                      {mode.attempts > 0 && <Button onClick={() => (reveal(), setMode({ ...mode, done: true, fen: sel.fenBefore, lastMove: undefined, feedback: undefined }))}>Show solution</Button>}
                      <Button variant="ghost" onClick={() => setMode({ kind: 'view' })}>Cancel</Button>
                    </>
                  )}
                  {mode.kind === 'retry' && mode.done && <Button variant="ghost" onClick={() => setMode({ kind: 'view' })}>Back to game</Button>}
                  {severe && sel.refutation.length > 0 && mode.kind === 'view' && (
                    <Button onClick={() => showLine(`Why ${sel.san} fails`, sel.fenAfter, sel.refutation)}>▶ Show follow-up</Button>
                  )}
                  {severe && mode.kind === 'view' && !isRevealed && <Button variant="ghost" onClick={reveal}>Show best move</Button>}
                  {isRevealed && sel.bestPv.length > 0 && sel.best !== sel.uci && mode.kind !== 'line' && (
                    <Button variant="ghost" onClick={() => showLine('Best line', sel.fenBefore, sel.bestPv)}>▶ Best line</Button>
                  )}
                  {mode.kind === 'line' && (
                    <>
                      <Button onClick={() => setMode({ ...mode, idx: 0 })}>Replay</Button>
                      <Button variant="ghost" onClick={() => setMode({ kind: 'view' })}>Back to game</Button>
                    </>
                  )}
                </div>
                {mode.kind === 'line' && (
                  <p className="mt-2 text-xs text-stone-400" data-testid="line-moves">
                    {mode.moves.map((m, i) => (
                      <span key={i} className={i < mode.idx ? 'text-stone-100' : 'text-stone-600'}>{m.color === 'w' || i === 0 ? `${m.before.split(' ')[5]}${m.color === 'w' ? '.' : '…'} ` : ''}{m.san} </span>
                    ))}
                  </p>
                )}
              </>
            )}
          </div>
        </Panel>

        <Panel title="Summary">
          <div className="p-3 text-sm" data-testid="summary">
            {analysis.opening ? (
              <p>
                <span className="font-mono text-stone-400">{analysis.opening.eco}</span> {analysis.opening.name}
                <span className="block text-xs text-stone-500">
                  {analysis.opening.leftBookAt === null
                    ? 'The whole game stayed in known theory.'
                    : <>Left the book with <button className="underline" onClick={() => goTo(analysis.opening!.leftBookAt! + 1)}>{moveLabel(analysis.plies[analysis.opening.leftBookAt])}</button> ({analysis.plies[analysis.opening.leftBookAt].color === user ? 'you' : 'your opponent'}).</>}
                </span>
              </p>
            ) : (
              <p className="text-stone-500">Opening not in the book.</p>
            )}
            <table className="mt-3 w-full text-left tabular-nums">
              <thead className="text-xs text-stone-500">
                <tr><th className="font-normal">Accuracy</th><th className="font-normal">Overall</th><th className="font-normal">Open.</th><th className="font-normal">Middle</th><th className="font-normal">End</th></tr>
              </thead>
              <tbody>
                {(['w', 'b'] as Color[]).map((c) => (
                  <tr key={c} className={c === user ? 'font-semibold text-white' : 'text-stone-400'} data-testid={`accuracy-${c}`}>
                    <td>{colorName(c)}{c === user ? ' (you)' : ''}</td>
                    <td>{pct(acc[c].overall)}</td>
                    <td>{pct(acc[c].opening)}</td>
                    <td>{pct(acc[c].middlegame)}</td>
                    <td>{pct(acc[c].endgame)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-x-3 text-xs">
              {(Object.keys(CLASSIFICATIONS) as Classification[]).map((k) => (
                <div key={k} className="contents">
                  <span><ClassBadge c={k} /> {CLASSIFICATIONS[k].label}</span>
                  <span className={`text-right tabular-nums ${user === 'w' ? 'text-white' : 'text-stone-500'}`}>{analysis.counts.w[k] ?? 0}</span>
                  <span className={`text-right tabular-nums ${user === 'b' ? 'text-white' : 'text-stone-500'}`}>{analysis.counts.b[k] ?? 0}</span>
                </div>
              ))}
            </div>
            {game.blunderCards && game.blunderCards.length > 0 && (
              <p className="mt-3 rounded-md bg-stone-800 px-2 py-1.5 text-xs text-stone-300">
                🧠 {game.blunderCards.length} of your mistakes {game.blunderCards.length === 1 ? 'was' : 'were'} added to your Daily Warm-Up as puzzles.
              </p>
            )}
            <p className="mt-2 text-xs text-stone-600">Stockfish depth {analysis.depth}.</p>
          </div>
        </Panel>

        <Panel title="Moves">
          <div className="max-h-72 overflow-y-auto" data-scroll-container>
            <MoveList
              moves={record.moves}
              ply={ply}
              startsWithBlack={record.startFen.split(' ')[1] === 'b'}
              onSelect={goTo}
              annotate={(i) => {
                const c = analysis.plies[i]?.classification
                return c && c !== 'best' && c !== 'excellent' && c !== 'good' ? <ClassBadge c={c} small /> : null
              }}
            />
          </div>
        </Panel>
      </div>
    </div>
  )
}

const arrow = (uci: string | null, brush: BoardShape['brush']): BoardShape[] =>
  uci ? [{ orig: uci.slice(0, 2) as Square, dest: uci.slice(2, 4) as Square, brush }] : []

function ClassBadge({ c, small }: { c: Classification; small?: boolean }) {
  const meta = CLASSIFICATIONS[c]
  return (
    <span
      title={meta.label}
      aria-label={meta.label}
      className={`inline-flex items-center justify-center rounded-full font-bold text-stone-950 ${small ? 'ml-1 h-4 min-w-4 px-0.5 text-[10px]' : 'h-5 min-w-5 px-1 text-xs'}`}
      style={{ background: meta.color }}
    >
      {meta.symbol}
    </span>
  )
}

function EvalBar({ score, orientation }: { score: Score | null; orientation: 'white' | 'black' }) {
  const white = score ? winPercentOf(score) : 50
  const label = score ? formatEval(score) : ''
  const whiteOnBottom = orientation === 'white'
  return (
    <div className="relative w-5 shrink-0 overflow-hidden rounded bg-stone-700" aria-label={`Evaluation ${label}`} data-testid="eval-bar">
      <div
        className="absolute inset-x-0 bg-stone-100 transition-all duration-300"
        style={whiteOnBottom ? { bottom: 0, height: `${white}%` } : { top: 0, height: `${white}%` }}
      />
      <span className={`absolute inset-x-0 text-center text-[9px] font-bold ${white >= 50 === whiteOnBottom ? 'bottom-1 text-stone-900' : 'top-1 text-stone-100'}`}>{label.replace('+', '')}</span>
    </div>
  )
}

function EvalGraph({ series, analysis, ply, user, onSelect }: { series: number[]; analysis: GameAnalysis; ply: number; user: Color; onSelect: (p: number) => void }) {
  const n = series.length - 1
  if (n < 1) return null
  const W = 600
  const H = 120
  const x = (i: number) => (i / n) * W
  const y = (cp: number) => H - (winPercent(cp) / 100) * H
  const pts = series.map((cp, i) => `${x(i).toFixed(1)},${y(cp).toFixed(1)}`).join(' ')
  return (
    <div className="relative h-28 w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-full w-full cursor-pointer rounded bg-stone-800"
        preserveAspectRatio="none"
        role="img"
        aria-label="Evaluation graph: click to jump to a move"
        data-testid="eval-graph"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          onSelect(Math.round(((e.clientX - r.left) / r.width) * n))
        }}
      >
        <polygon points={`0,${H} ${pts} ${W},${H}`} fill="#e7e5e4" />
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="#78716c" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <line x1={x(ply)} x2={x(ply)} y1={0} y2={H} stroke="#10b981" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Markers as HTML so they stay round (the SVG is stretched) and are keyboard-focusable. */}
      {analysis.plies.map((p) =>
        CLASSIFICATIONS[p.classification].severity >= 2 ? (
          <button
            key={p.ply}
            title={`${moveLabel(p)} — ${CLASSIFICATIONS[p.classification].label}`}
            aria-label={`${moveLabel(p)} — ${CLASSIFICATIONS[p.classification].label}`}
            onClick={() => onSelect(p.ply + 1)}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-stone-900 ${p.color === user ? 'size-3' : 'size-2'}`}
            style={{ left: `${(x(p.ply + 1) / W) * 100}%`, top: `${(y(series[p.ply + 1]) / H) * 100}%`, background: CLASSIFICATIONS[p.classification].color }}
          />
        ) : null,
      )}
    </div>
  )
}
