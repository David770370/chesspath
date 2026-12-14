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
- [x] **M2 – SRS, curriculum, puzzles, Woodpecker, daily queue & streaks**
- [ ] M3 – Stockfish worker, endgame simulator, blunder extractor, game review/coach
- [ ] M4 – Maia bots via onnxruntime-web

## Milestone 2 overview

| Screen | What it does |
|---|---|
| **Today** (`#/`) | Builds the Dynamic Daily Queue the first time you open the app each day: blunder warm-up → 10 SRS reviews → 15-puzzle Woodpecker sprint → next lesson. Streak + freezes. |
| **Puzzles** | Rated trainer (simplified Elo, K=40 while provisional). Misses are added to your SRS deck. |
| **Woodpecker** | Fixed set of 50 puzzles near your rating, 4 cycles, stopwatch, target = half the previous cycle. |
| **Lessons** | Curriculum tree (4 tiers) with 5 interactive starter lessons; finished exercises become SRS cards. |

**No shifting calendar.** A session is built from whatever is due *now*, most-overdue first and capped at
10 reviews, so missed days pause the queue instead of piling it up. Streaks earn a freeze every 7 days
(max 2) which bridges missed days.

**SM-2.** Clean first-try solve → 1d → 6d → interval × EF. Any wrong move, hint or "show solution" →
repetitions 0, interval 1, and the card is re-queued in the current step until solved cleanly
(graded only once per session).

**Puzzle data** (`src/data/puzzles.json`, Lichess CSV schema): 105 real Lichess puzzles (CC0) taken from the
test fixtures of Lichess's open-source puzzle generator, each re-verified with Stockfish 19
(legal line, winning, unique first move). Themes are Lichess's own names. *Ratings are estimates*
(the fixtures don't carry Lichess ratings): puzzles are ordered by an engine-derived difficulty
signal and spread over 700–1900. `parseLichessCsv()` can import the full Lichess database later.

**Persistence** is IndexedDB via Dexie (`src/db/db.ts`): plain-JSON rows with string keys and ISO day
strings, one table per future Postgres table.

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
  lib/srs/ lib/rating/ lib/streak.ts lib/daily/plan.ts   SM-2, Elo, streak, daily queue (pure, tested)
  lib/puzzles/            Lichess adapter + move judging
  db/                     Dexie schema + repository (tested with fake-indexeddb)
  data/                   puzzles.json, lessons.ts (curriculum)
  components/puzzle/      PuzzlePlayer (shared by reviews, trainer, Woodpecker, lessons)
  pages/                  Today, SessionStep, Puzzles, Woodpecker, Lessons, BoardLab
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
