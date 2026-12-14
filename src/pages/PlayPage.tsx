import { useEffect, useMemo, useState } from 'react'
import type { Color, Square } from 'chess.js'
import { ChessBoard } from '../components/board/ChessBoard'
import { PromotionDialog } from '../components/board/PromotionDialog'
import { MoveList } from '../components/MoveList'
import { Button, Panel } from '../components/ui'
import { BOTS, botById, type Bot } from '../bots/bots'
import { acceptsDraw, botGamePgn, botTurn, chessOf, movesOf, ruleEnding, userScore, type BotGameState, type Ending } from '../bots/game'
import { maia, useMaiaStatus } from '../bots/maiaClient'
import { checkedKingSquare, isPromotionMove, legalDests, sideOf, toUci } from '../lib/chess/logic'
import type { PromotionPiece } from '../lib/chess/types'
import { playSound, soundForMove } from '../lib/audio/sounds'
import { importGame } from '../db/games'
import { startAnalysis, useAnalysisJob } from '../lib/analysis/jobs'
import { navigate } from '../lib/router'

const STORE = 'chesspath.botGame'
const load = (): (BotGameState & { savedId?: string }) | null => {
  try {
    const raw = localStorage.getItem(STORE)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function PlayPage() {
  const [game, setGame] = useState(load)
  useEffect(() => {
    if (game) localStorage.setItem(STORE, JSON.stringify(game))
    else localStorage.removeItem(STORE)
  }, [game])
  const bot = game && botById(game.botId)
  if (!game || !bot) return <BotSelector onStart={(botId, userColor) => setGame({ botId, userColor, moves: [], startedAt: Date.now(), hopeless: 0 })} />
  return <BotGame key={game.startedAt} bot={bot} game={game} setGame={setGame} />
}

// ───────────────────────── Selector ─────────────────────────

function ModelStatus() {
  const st = useMaiaStatus()
  if (st.state === 'loading')
    return (
      <div className="text-xs text-stone-400" data-testid="maia-loading">
        Downloading the Maia network (one time, {st.total ? Math.round(st.total / 1e6) : 46} MB)… {st.total ? Math.round((st.loaded / st.total) * 100) : 0}%
        <div className="mt-1 h-1.5 overflow-hidden rounded bg-stone-800">
          <div className="h-full bg-emerald-500" style={{ width: `${st.total ? (st.loaded / st.total) * 100 : 2}%` }} />
        </div>
      </div>
    )
  if (st.state === 'error')
    return (
      <p role="alert" className="text-sm text-red-300">
        Maia could not start: {st.message} <Button variant="ghost" onClick={() => void maia.load().catch(() => undefined)}>Retry</Button>
      </p>
    )
  if (st.state === 'ready') return <p className="text-xs text-emerald-400" data-testid="maia-ready">✓ Maia is ready{st.fromCache ? ' (loaded from this device)' : ''}.</p>
  return <p className="text-xs text-stone-500">The bots run entirely in your browser. The first game downloads the Maia network (~46 MB, cached afterwards).</p>
}

function BotSelector({ onStart }: { onStart: (botId: string, color: Color) => void }) {
  const [botId, setBotId] = useState(BOTS[1].id)
  const [color, setColor] = useState<'w' | 'b' | 'random'>('w')
  // Start the download as soon as the user is choosing an opponent.
  useEffect(() => void maia.load().catch(() => undefined), [])
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4">
      <div>
        <h1 className="text-xl font-bold">Play Bots</h1>
        <p className="text-sm text-stone-400">
          Human-like opponents powered by <strong className="text-stone-200">Maia</strong>, a neural network trained on millions of human games to play like people of a given rating — including their mistakes. Every finished game goes straight to Game Review, and your blunders become warm-up puzzles.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="Opponent">
        {BOTS.map((b) => (
          <li key={b.id}>
            <button
              role="radio"
              aria-checked={botId === b.id}
              onClick={() => setBotId(b.id)}
              className={`h-full w-full rounded-xl border p-4 text-left transition ${botId === b.id ? 'border-emerald-500 bg-emerald-950/40' : 'border-stone-800 bg-stone-900/70 hover:border-stone-600'}`}
            >
              <div className="flex items-center gap-3">
                <span className="text-3xl" aria-hidden>{b.avatar}</span>
                <div>
                  <div className="font-semibold">{b.name}</div>
                  <div className="text-sm text-stone-400 tabular-nums">≈ {b.elo} Elo</div>
                </div>
              </div>
              <p className="mt-2 text-sm text-stone-400">{b.style}</p>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-stone-800 bg-stone-900/70 p-4">
        <fieldset className="flex items-center gap-3 text-sm">
          <legend className="sr-only">Your colour</legend>
          <span className="text-stone-400">You play</span>
          {(
            [
              ['w', 'White'],
              ['b', 'Black'],
              ['random', 'Random'],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className="flex items-center gap-1">
              <input type="radio" name="color" className="accent-emerald-500" checked={color === v} onChange={() => setColor(v)} />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="min-w-48 flex-1"><ModelStatus /></div>
        <Button variant="primary" onClick={() => onStart(botId, color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color)}>
          Play {botById(botId)!.name} →
        </Button>
      </div>
    </div>
  )
}

// ───────────────────────── Game ─────────────────────────

type GameWithSave = BotGameState & { savedId?: string }

function BotGame({ bot, game, setGame }: { bot: Bot; game: GameWithSave; setGame: (g: GameWithSave | null) => void }) {
  const chess = useMemo(() => chessOf(game), [game])
  const moves = useMemo(() => movesOf(game), [game])
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null)
  const [syncToken, setSyncToken] = useState(0)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const status = useMaiaStatus()
  const job = useAnalysisJob(game.savedId ?? '')
  const botColor: Color = game.userColor === 'w' ? 'b' : 'w'
  const over = Boolean(game.ending)
  const botToMove = !over && chess.turn() === botColor
  const thinking = botToMove && !error

  const end = (g: GameWithSave, ending: Ending) => {
    const finished = { ...g, ending }
    playSound('gameEnd')
    setGame(finished)
    // Feed the game straight into Game Review (Stockfish analysis → blunder cards).
    void importGame({ pgn: botGamePgn(finished, bot), userColor: g.userColor, source: 'bot', bot: { elo: bot.elo } }).then((row) => {
      startAnalysis(row.id)
      setGame({ ...finished, savedId: row.id })
    })
  }

  const apply = (g: GameWithSave, uci: string): GameWithSave | null => {
    const c = chessOf(g)
    let m
    try {
      m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    } catch {
      return null
    }
    playSound(soundForMove(m, { givesCheck: c.inCheck(), gameOver: c.isGameOver() }))
    const next = { ...g, moves: [...g.moves, uci] }
    const e = ruleEnding(c)
    if (e) {
      end(next, e)
      return null
    }
    return next
  }

  // Bot's move: Maia prediction + a human-like pause.
  useEffect(() => {
    if (!botToMove) return
    let cancelled = false
    const t0 = performance.now()
    maia
      .predict(chess.fen(), bot.elo, bot.elo)
      .then(async (pred) => {
        const decision = botTurn(pred, game)
        const pause = 500 + Math.random() * 900 - (performance.now() - t0)
        if (pause > 0) await new Promise((r) => setTimeout(r, pause))
        if (cancelled) return
        if (decision.kind === 'resign') {
          setNote(`${bot.name} resigned.`)
          return end(game, { result: botColor === 'w' ? '0-1' : '1-0', reason: `${bot.name} resigned` })
        }
        const next = apply({ ...game, hopeless: decision.hopeless }, decision.uci)
        if (next) setGame(next)
      })
      .catch((e: Error) => {
        if (cancelled) return
        setError(e.message)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botToMove, game.moves.length, syncToken])

  const userMove = (from: Square, to: Square, promotion?: PromotionPiece) => {
    if (over || chess.turn() !== game.userColor) return
    const uci = toUci({ from, to, promotion })
    const next = apply(game, uci)
    if (next) setGame(next)
    else if (!chessOf(game).moves({ verbose: true }).some((m) => toUci(m) === uci)) setSyncToken((t) => t + 1)
    setNote(null)
  }
  const onMove = (from: Square, to: Square) => {
    if (isPromotionMove(chess, from, to)) return setPromo({ from, to })
    userMove(from, to)
  }

  const resign = () => end(game, { result: game.userColor === 'w' ? '0-1' : '1-0', reason: 'You resigned' })
  const offerDraw = async () => {
    const pred = await maia.predict(chess.fen(), bot.elo, bot.elo)
    // `value` is for the side to move (the user); the bot's view is the complement.
    const botView = { ...pred, value: 1 - pred.value }
    if (acceptsDraw(botView, game.moves.length)) end(game, { result: '1/2-1/2', reason: 'Draw agreed' })
    else setNote(`${bot.name} declines the draw${game.moves.length < 40 ? ' — too early' : ''}.`)
  }

  const last = moves[moves.length - 1]
  const score = game.ending ? userScore(game.ending, game.userColor) : null

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_22rem]" data-testid="bot-game" data-over={over} data-turn={chess.turn()}>
      <div className="flex flex-col gap-2">
        <PlayerBar avatar={bot.avatar} name={bot.name} sub={`Maia ≈ ${bot.elo}`} active={botToMove} right={thinking ? 'thinking…' : ''} />
        <div className="relative mx-auto w-full max-w-[min(100%,calc(100vh-14rem))]">
          <ChessBoard
            fen={chess.fen()}
            orientation={sideOf(game.userColor)}
            turnColor={sideOf(chess.turn())}
            movableColor={!over && chess.turn() === game.userColor ? sideOf(game.userColor) : undefined}
            dests={!over && chess.turn() === game.userColor ? legalDests(chess) : undefined}
            lastMove={last ? [last.from, last.to] : undefined}
            check={checkedKingSquare(chess)}
            syncToken={syncToken}
            onMove={onMove}
          />
          {promo && (
            <PromotionDialog
              color={sideOf(game.userColor)}
              onPick={(p) => {
                setPromo(null)
                userMove(promo.from, promo.to, p)
              }}
              onCancel={() => {
                setPromo(null)
                setSyncToken((t) => t + 1)
              }}
            />
          )}
        </div>
        <PlayerBar avatar="🙂" name="You" sub={game.userColor === 'w' ? 'White' : 'Black'} active={!over && !botToMove} right="" />
      </div>

      <div className="flex flex-col gap-4">
        {game.ending ? (
          <section className="rounded-xl border border-stone-700 bg-stone-900 p-4 text-center" data-testid="game-result">
            <p className="text-3xl">{score === 1 ? '🏆' : score === 0.5 ? '🤝' : '💪'}</p>
            <h2 className="mt-1 text-xl font-bold">{score === 1 ? 'You won!' : score === 0.5 ? 'Draw' : `${bot.name} won`}</h2>
            <p className="text-sm text-stone-400">{game.ending.reason} · {game.ending.result}</p>
            <div className="mt-3 text-sm text-stone-300">
              {!game.savedId ? 'Saving…' : job?.running ? `Stockfish is reviewing the game… ${job.total ? Math.round((job.done / job.total) * 100) : 0}%` : 'Review ready — your mistakes are now in tomorrow’s warm-up.'}
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button variant="primary" disabled={!game.savedId} onClick={() => navigate(`/review/${game.savedId}`)}>Review game</Button>
              <Button onClick={() => setGame({ botId: bot.id, userColor: game.userColor === 'w' ? 'b' : 'w', moves: [], startedAt: Date.now(), hopeless: 0 })}>Rematch (swap colours)</Button>
              <Button variant="ghost" onClick={() => setGame(null)}>New opponent</Button>
            </div>
          </section>
        ) : (
          <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900/70 p-3">
            <span className="text-sm text-stone-300" aria-live="polite" data-testid="game-status">
              {thinking ? `${bot.name} is thinking…` : botToMove ? `${bot.name} to move` : chess.inCheck() ? 'Your move — check!' : 'Your move'}
            </span>
            <div className="flex gap-2">
              <Button onClick={() => void offerDraw()} disabled={botToMove}>½ Offer draw</Button>
              <Button onClick={resign}>⚐ Resign</Button>
            </div>
          </section>
        )}
        {note && <p className="rounded-md bg-stone-800 px-3 py-2 text-sm text-stone-200" role="status">{note}</p>}
        {(error || status.state === 'error') && (
          <p role="alert" className="rounded-md bg-red-950 px-3 py-2 text-sm text-red-300">
            {bot.name} couldn’t move: {error ?? (status.state === 'error' ? status.message : '')}{' '}
            <Button
              variant="ghost"
              onClick={() => {
                setError(null)
                if (status.state === 'error') void maia.load().catch(() => undefined)
                setSyncToken((t) => t + 1)
              }}
            >
              Retry
            </Button>
          </p>
        )}
        {status.state === 'loading' && <ModelStatus />}
        <Panel title="Moves">
          <div className="max-h-80 overflow-y-auto" data-scroll-container>
            {moves.length ? <MoveList moves={moves} ply={moves.length} startsWithBlack={false} onSelect={() => undefined} /> : <p className="px-3 py-4 text-sm text-stone-500">{game.userColor === 'w' ? 'You have White — make the first move.' : `${bot.name} opens…`}</p>}
          </div>
        </Panel>
        <p className="text-xs text-stone-500">No engine help during the game. Stockfish reviews it afterwards.</p>
      </div>
    </div>
  )
}

function PlayerBar({ avatar, name, sub, active, right }: { avatar: string; name: string; sub: string; active: boolean; right: string }) {
  return (
    <div className={`flex items-center gap-2 rounded-md px-2 py-1 ${active ? 'bg-stone-800' : ''}`}>
      <span className="text-xl" aria-hidden>{avatar}</span>
      <span className="font-semibold">{name}</span>
      <span className="text-xs text-stone-400">{sub}</span>
      <span className="ml-auto text-xs text-emerald-300">{right}</span>
    </div>
  )
}
