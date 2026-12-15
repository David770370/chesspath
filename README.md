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
- [x] **M3 – Stockfish worker, game review & coach, blunder extractor, endgame simulator**
- [x] **M4 – Maia human-like bots (onnxruntime-web)**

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

## Milestone 3 overview

| Screen | What it does |
|---|---|
| **Game Review** (`#/review`) | Paste a PGN (or press *Review game* in Board Lab). Stockfish analyses every position (depth 12, MultiPV 2) in a Web Worker. You get an eval graph with key-moment markers, an eval bar, accuracy overall and by phase (opening/middlegame/endgame), the opening name and ECO code with the move that left the book, and a classification for every move (Book, Best, Excellent, Good, Inaccuracy, Mistake, Miss, Blunder). |
| ↳ Coach | Rule-based, plain-English explanations built from the engine line and the board: hanging piece, fork, pin, skewer, discovered attack, allowed mate, king safety, missed mate or win. Arrows are drawn on the board. The best move stays hidden until you reveal it. |
| ↳ Key moments | *Next key moment* jumps to your next mistake. *Retry move* lets you find a better move: the engine checks any alternative you try. *Show follow-up* animates the refutation, 3–5 moves deep. |
| ↳ Blunder loop | Your 3 worst moves (Δ ≥ 200 cp, or a missed mate or win) become `user_blunder` SRS cards. If today's session is still open they join its warm-up; otherwise they lead the next one. |
| **Endgames** (`#/endgames`) | 10 drills against full-strength Stockfish: Q and R mates, opposition and key squares, K+P defence, a pawn breakthrough race, Lucena, Philidor, Vancura, and the bishop-and-knight mate. **Strict mode:** if your move turns a win into a draw (eval below +1.5, or any rules draw), or a draw into a loss, the drill stops, shows the move that kept it as a green arrow, and offers a reset. |
| **Today**, step 4 | Alternates by day: after a completed lesson the next session gives an endgame drill, then a lesson again. Once all lessons are done, it is drills only. |

**Engine.** Stockfish 19 "lite single-threaded" WASM build (npm `stockfish`, **GPLv3**). It is copied to
`public/engine/` by `scripts/copy-engine.mjs` (this runs automatically before `dev`, `build` and `test`) and runs as a
classic Web Worker. `src/engine/engine.ts` queues UCI searches one at a time, so the review, retry checks
and endgame drills can share one worker. Tests drive the same class through a Node child process.
*Distributing a build that includes Stockfish means complying with the GPLv3.*

**Accuracy and classification** follow Lichess's open formulas: win% = 50 + 50·(2/(1+e^(−0.00368·cp)) − 1).
Move accuracy is computed from the win% drop, and game accuracy is the mean of the arithmetic and harmonic means.
Centipawn-loss bands are capped by Lichess's win%-drop thresholds (5/10/15). A move equal to the engine's
choice always counts as Best with zero loss.

**Openings**: `src/data/openings.json` is built from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)
(CC0) by `scripts/build-openings.mjs`. It holds 3,865 EPD-keyed positions, so transpositions are recognised, and loads lazily (62 KB gzipped).

**Optional LLM coach**: not included yet. The rule-based coach covers the spec's motifs offline. An LLM layer
could be fed the same `CoachNote` + PV data later.

## Milestone 4 overview

| Screen | What it does |
|---|---|
| **Play Bots** (`#/play`) | Five opponents: Pip 700, Rosa 1000, Kai 1300, Mira 1600, Viktor 1900. Every bot move comes from **Maia-3**, a neural network trained on human games and conditioned on the bot's Elo, so the bots make the kinds of mistakes real players at that level make. No random blunders from Stockfish. Choose White, Black or random. There's offer draw and resign, and the game survives a page reload. |
| ↳ After the game | The finished game is saved and Stockfish analyses it automatically. *Review game* opens Game Review, and your worst moves become warm-up SRS cards (Milestone 3 pipeline). |

**How the bots choose moves.** The board is encoded as 64×12 one-hot planes, mirrored when Black is to move. The
network returns a policy over a 4352-move vocabulary plus win/draw/loss logits. The bot samples from the
policy over legal moves, ignoring anything under 2%, so its play varies but stays human-like. It resigns
after three turns in a row where Maia's own evaluation gives it under 4%, but never before move 20. It
accepts a draw offer after move 20 when it doesn't think it is better. A pause of 0.5–1.4 s keeps the
pace human. See `src/bots/`.

**Runtime.** `onnxruntime-web` (CPU/WASM, single thread, so no cross-origin isolation headers are needed) runs in a
module Web Worker (`src/bots/maia.worker.ts`). The model (`public/models/maia3.onnx`, 46 MB, float16
weights) downloads with a progress bar on first use and is then kept in Cache Storage. One move takes about 130 ms.

**Model and licence.** `maia3.onnx` is the Maia-3 network published by the University of Toronto CSSLab in
[maia-platform-frontend](https://github.com/CSSLab/maia-platform-frontend) (**GPLv3**). The move-vocabulary
layout and input encoding follow that project. Combined with Stockfish (also GPLv3), a distributed build of
ChessPath should be released under the GPLv3.

## iPhone / iPad app (Capacitor + Xcode)

The `ios/` folder is a ready-made Xcode project ([Capacitor](https://capacitorjs.com) 9). The app shows the built
site in a native web view, and everything ships inside the app: Stockfish, the Maia network, puzzles and openings.
So it works offline from the first launch, with no model download. Requires a Mac with Xcode and **Node.js 24+**.

```bash
npm install
npm run ios        # build the site, copy it into ios/, open Xcode
```

In Xcode: select the **App** target → **Signing & Capabilities** → set **Team** to your Apple ID. If Xcode says the
bundle identifier is taken, change `io.github.david770370.chesspath` to something unique, both there and in
`capacitor.config.ts`. Then connect your iPhone (Settings → Privacy & Security → Developer Mode on), pick it as the run
destination and press ▶. The first time, trust the developer on the phone: Settings → General → VPN & Device
Management. On an Apple Silicon Mac you can also run it on **My Mac (Designed for iPad)**.

After changing the code, run `npm run ios:sync` and press ▶ again.

- **Free Apple ID:** the app runs for 7 days, then reinstall it from Xcode. A paid developer account ($99/yr)
  makes that a year and adds TestFlight.
- **Storage:** progress is stored in the app's own web storage, separate from any browser. iOS may clear it
  if the device runs very low on space.
- **App Store:** Stockfish and Maia are GPLv3, which is widely considered incompatible with App Store distribution
  terms. Fine for your own devices; get advice before publishing.
- Icon and launch screen are generated from `assets/` (`assets/icon.svg`).

## Website + installable app (Netlify)

The same code also runs as a website you can install on a phone or computer, and it works offline after the
first visit (a service worker caches the app, Stockfish and puzzles; the Maia model is cached the first time you
play a bot).

1. Sign in at [netlify.com](https://netlify.com) with GitHub → **Add new site → Import an existing project** →
   GitHub → pick `chesspath` (allow Netlify to see the private repo).
2. Leave the settings as they are: `netlify.toml` already sets the build (`npm run build`, Node 24, publish
   `dist`). Press **Deploy**. Each push to `main` redeploys.
3. Open the site address (you can rename it under **Site configuration → Change site name**).

Install it:

- **iPhone/iPad:** Safari → Share → **Add to Home Screen**.
- **Mac:** Safari → File → **Add to Dock**, or Chrome/Edge → the install icon in the address bar.
- **Android / Windows:** Chrome/Edge → **Install app**.

### Moving progress between devices

Each copy (Xcode app, website, every browser) keeps its own progress on that device. Open **⚙ Settings →
Backup**: *Download file* (or *Share…* / *Copy as text*) on one device, then *Restore* on the other. Restoring
replaces that device's progress, after a confirmation. Downloading a backup now and then is also the best
protection against lost storage: Safari may delete data of a site you haven't opened for 7 days, but not of one
added to the Home Screen.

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
  engine/                 Stockfish UCI wrapper (Web Worker; Node transport for tests)
  lib/analysis/           win%/accuracy, phases, ECO book, classification, coach, review pipeline
  lib/endgames/           drill definitions + strict win/draw verdicts (engine-verified in tests)
  db/games.ts             game import, analysis + blunder-card pipeline
  bots/                   Maia encoding, worker + client, bot roster, game rules (resign/draw/PGN)
  pages/                  Today, SessionStep, Puzzles, Woodpecker, Lessons, BoardLab, Review, Endgames, Play
```

## Design notes

- **chess.js is the only rules authority.** chessground just renders and reports
  `from → to`; legal destinations come from `legalDests()`. There is no custom move logic.
- **`GameRecord` = `startFen` + verbose `Move[]` + headers.** Positions are derived, so it
  serializes cleanly to IndexedDB/Postgres later. Moving while viewing an earlier ply truncates
  the later moves (analysis-board behaviour).
- **Arrows:** user-drawn shapes are chessground's native right-drag drawing; programmatic
  annotations (engine arrows, lessons, threats) go through the `autoShapes` prop.

## Keyboard

`←`/`→` step, `Home`/`End` jump, `F` flip board.
