import { useCallback, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import type { Move } from 'chess.js'
import {
  checkFen,
  checkedKingSquare,
  fenAtPly,
  gameStatus,
  legalDests,
  newRecord,
  recordFromPgn,
  recordToPgn,
  sideOf,
} from '../lib/chess/logic'
import type { GameRecord, MoveInput } from '../lib/chess/types'
import { playSound, soundForMove } from '../lib/audio/sounds'

interface State {
  record: GameRecord
  /** Ply currently shown on the board (0 = start position). */
  ply: number
}

/**
 * Game state for any screen with a board: holds a GameRecord plus a view cursor.
 * Moving while viewing an earlier ply truncates the later moves (analysis-board behaviour).
 */
export function useChessGame(initialFen?: string) {
  const [state, setState] = useState<State>(() => ({ record: newRecord(initialFen), ply: 0 }))
  const { record, ply } = state

  const view = useMemo(() => {
    const fen = fenAtPly(record, ply)
    const chess = new Chess(fen)
    const last = ply > 0 ? record.moves[ply - 1] : undefined
    return {
      fen,
      chess,
      turn: sideOf(chess.turn()),
      dests: legalDests(chess),
      status: gameStatus(chess),
      check: checkedKingSquare(chess),
      lastMove: last ? ([last.from, last.to] as [Move['from'], Move['to']]) : undefined,
      lastMoveObj: last,
    }
  }, [record, ply])

  const move = useCallback(
    (input: MoveInput | string, opts: { silent?: boolean } = {}): Move | null => {
      const chess = new Chess(fenAtPly(record, ply))
      let played: Move
      try {
        played = chess.move(input)
      } catch {
        if (!opts.silent) playSound('illegal')
        return null
      }
      if (!opts.silent) playSound(soundForMove(played, { givesCheck: chess.isCheck(), gameOver: chess.isGameOver() }))
      setState({ record: { ...record, moves: [...record.moves.slice(0, ply), played] }, ply: ply + 1 })
      return played
    },
    [record, ply],
  )

  const goTo = useCallback(
    (target: number) => {
      const clamped = Math.max(0, Math.min(record.moves.length, target))
      if (clamped === ply) return
      // Audible feedback when stepping forward through a game.
      if (clamped === ply + 1) {
        const m = record.moves[ply]
        const after = new Chess(m.after)
        playSound(soundForMove(m, { givesCheck: after.isCheck(), gameOver: after.isGameOver() }))
      }
      setState({ record, ply: clamped })
    },
    [record, ply],
  )

  const loadFen = useCallback((fen: string): string | null => {
    const res = checkFen(fen)
    if (!res.ok) return res.error
    setState({ record: newRecord(fen), ply: 0 })
    return null
  }, [])

  const loadPgn = useCallback((pgn: string): string | null => {
    try {
      const rec = recordFromPgn(pgn)
      setState({ record: rec, ply: rec.moves.length })
      return null
    } catch (e) {
      return (e as Error).message
    }
  }, [])

  const reset = useCallback(() => setState({ record: newRecord(), ply: 0 }), [])

  const undo = useCallback(() => {
    if (ply === 0) return
    setState({ record: { ...record, moves: record.moves.slice(0, ply - 1) }, ply: ply - 1 })
  }, [record, ply])

  const pgn = useCallback(() => recordToPgn(record), [record])

  return { record, ply, ...view, move, goTo, loadFen, loadPgn, reset, undo, pgn }
}

export type ChessGame = ReturnType<typeof useChessGame>
