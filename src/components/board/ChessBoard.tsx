import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Chessground } from 'chessground'
import type { Api } from 'chessground/api'
import type { Config } from 'chessground/config'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import type { Square } from 'chess.js'
import type { Side } from '../../lib/chess/types'

import 'chessground/assets/chessground.base.css'
import 'chessground/assets/chessground.brown.css'
import 'chessground/assets/chessground.cburnett.css'

export type BoardShape = DrawShape

export interface ChessBoardProps {
  fen: string
  orientation?: Side
  /** Side to move (drives which pieces animate/are draggable). */
  turnColor: Side
  /** Who may move pieces: a side, 'both', or undefined/none for view-only. */
  movableColor?: Side | 'both'
  /** Legal moves for the side to move; from chess.js via `legalDests`. */
  dests?: Map<Square, Square[]>
  lastMove?: [Square, Square]
  check?: Square
  /** Programmatic arrows/circles (engine hints, threats, lesson annotations). */
  autoShapes?: BoardShape[]
  coordinates?: boolean
  /** Bump to force the board back to `fen` (e.g. after a cancelled promotion). */
  syncToken?: number
  onMove?: (from: Square, to: Square) => void
  /** Called with user-drawn shapes whenever the user draws/erases arrows. */
  onShapesChange?: (shapes: BoardShape[]) => void
  onReady?: (api: Api) => void
}

/**
 * Thin React wrapper around chessground (Lichess's board). It is fully controlled:
 * chess rules live in chess.js; the board only renders and reports user moves.
 * Right-click + drag draws arrows (Shift/Ctrl = red, Alt = blue, Shift+Alt = yellow).
 */
export function ChessBoard(props: ChessBoardProps) {
  const el = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  // Latest callbacks without re-configuring the board on every render.
  const cb = useRef(props)
  useLayoutEffect(() => {
    cb.current = props
  })

  const { fen, orientation = 'white', turnColor, movableColor, dests, lastMove, check, coordinates = true, syncToken } = props

  const config = useMemo<Config>(
    () => ({
      fen,
      orientation,
      turnColor,
      lastMove: lastMove as Key[] | undefined,
      check: Boolean(check),
      coordinates,
      animation: { enabled: true, duration: 180 },
      highlight: { lastMove: true, check: true },
      movable: {
        free: false,
        color: movableColor,
        dests: (dests ?? new Map()) as Map<Key, Key[]>,
        showDests: true,
        events: { after: (orig, dest) => cb.current.onMove?.(orig as Square, dest as Square) },
      },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
      drawable: {
        enabled: true,
        visible: true,
        eraseOnClick: true,
        onChange: (shapes) => cb.current.onShapesChange?.(shapes),
      },
    }),
    // syncToken is intentionally a dependency: bumping it re-applies the same fen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fen, orientation, turnColor, movableColor, dests, lastMove?.[0], lastMove?.[1], check, coordinates, syncToken],
  )

  useEffect(() => {
    if (!el.current) return
    const cg = Chessground(el.current, config)
    api.current = cg
    cb.current.onReady?.(cg)
    const ro = new ResizeObserver(() => cg.redrawAll())
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      cg.destroy()
      api.current = null
    }
    // Mount once; later updates go through api.set below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    api.current?.set(config)
  }, [config])

  useEffect(() => {
    api.current?.setAutoShapes(props.autoShapes ?? [])
  }, [props.autoShapes])

  return (
    <div className="board-shell select-none">
      <div ref={el} />
    </div>
  )
}
