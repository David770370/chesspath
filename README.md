# ChessPath

Adaptive chess trainer (beginner → ~1800). Vite + React 19 + TypeScript + Tailwind v4,
`chess.js` for rules, `chessground` for the board.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (vitest)
npm run typecheck
npm run build
```

## Milestone status

- [x] **M1 – Foundation & Board** (Board Lab page)
- [ ] M2 – SRS, curriculum, puzzles, Woodpecker, daily queue & streaks
- [ ] M3 – Stockfish worker, endgame simulator, blunder extractor, game review/coach
- [ ] M4 – Maia bots via onnxruntime-web

## Layout

```
src/
  lib/chess/logic.ts      pure chess.js helpers (dests, UCI, FEN/PGN, status, hanging pieces) + tests
  lib/chess/types.ts      GameRecord, MoveInput, GameStatus…
  lib/chess/samples.ts    sample games / positions
  lib/audio/sounds.ts     synthesized Web Audio sound effects (no asset files)
  hooks/useChessGame.ts   game state: record + view cursor, move/goTo/undo/load
  components/board/       ChessBoard (controlled chessground wrapper), PromotionDialog
  components/             MoveList, small UI primitives
  pages/BoardLab.tsx      M1 sandbox page
```

## Design notes

- **chess.js is the only rules authority.** chessground just renders and reports
  `from → to`; legal destinations come from `legalDests()`. There is no custom move logic.
- **`GameRecord` = `startFen` + verbose `Move[]` + headers.** Positions are derived, so it
  serializes cleanly to IndexedDB/Postgres later. Moving while viewing an earlier ply truncates
  the later moves (analysis-board behaviour).
- **Arrows:** user-drawn shapes are chessground's native right-drag drawing; programmatic
  annotations (engine arrows, lessons, threats) go through the `autoShapes` prop.
- `hangingPieces()` is the seed of Module F's "hanging piece" coach heuristic.

## Keyboard

`←`/`→` step, `Home`/`End` jump, `F` flip board.
