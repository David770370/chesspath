import type { CurriculumTier, Lesson } from '../lib/lessons/types'

/*
 * Starter curriculum. Every exercise was checked with Stockfish 19 so that its solution is the
 * single clearly-best move (or, for a final mating move, any checkmate is accepted).
 */
export const LESSONS: Lesson[] = [
  {
    id: 'opening-principles',
    tier: 1,
    title: 'Opening principles',
    category: 'opening',
    summary: 'Control the centre, develop knights and bishops, castle early.',
    steps: [
      {
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        text: 'Every opening has three jobs: **control the centre** (the four highlighted squares), **develop** your knights and bishops, and **castle** to keep your king safe.',
        shapes: [{ orig: 'd4' }, { orig: 'e4' }, { orig: 'd5' }, { orig: 'e5' }],
      },
      {
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        text: 'Start by putting a pawn in the centre. It controls central squares and opens lines for your bishop and queen.',
        task: { prompt: 'Claim the centre with a pawn.', solution: ['e2e4'], alsoAccept: ['d2d4'], success: 'Your pawn grabs central space and frees a bishop and the queen.', hint: 'Push a central pawn two squares.' },
      },
      {
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        text: '**Knights before bishops** is a good rule of thumb: knights belong on f3 and c3, where they hit the centre. A knight on the rim (a3/h3) is dim.',
        shapes: [{ orig: 'g1', dest: 'f3', brush: 'green' }, { orig: 'b1', dest: 'c3', brush: 'green' }],
        task: { prompt: 'Develop a knight towards the centre.', solution: ['g1f3'], alsoAccept: ['b1c3'], success: 'Developed, and it already attacks e5.', hint: 'Which knight move hits the centre?' },
      },
      {
        fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
        text: 'Both sides have developed a knight and a bishop. Bishops on c4/c5 aim at the weakest squares in the camp: **f7 and f2**, defended only by the king.',
        shapes: [{ orig: 'c4', dest: 'f7', brush: 'red' }, { orig: 'c5', dest: 'f2', brush: 'blue' }],
      },
      {
        fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
        text: 'The squares between king and rook are empty, so you can **castle**: it tucks the king behind pawns and brings the rook towards the centre.',
        task: { prompt: 'Castle kingside.', solution: ['e1g1'], success: 'King safe, rook ready for the centre. Opening jobs done!', hint: 'Drag the king two squares towards the rook.' },
      },
      {
        fen: 'r1bqkbnr/pppp1p1p/2n3p1/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4',
        text: 'A warning: bringing the **queen out early** lets the opponent develop with tempo. Here …g6 attacks the queen, so White must move it again while Black keeps developing.',
        shapes: [{ orig: 'g6', dest: 'h5', brush: 'red' }],
      },
    ],
  },
  {
    id: 'hanging-pieces',
    tier: 1,
    title: 'Hanging pieces',
    category: 'tactic',
    summary: 'Spot undefended pieces — yours and your opponent’s — before every move.',
    steps: [
      {
        fen: 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        text: 'A piece is **hanging** when it is attacked and nothing defends it. Before every move ask: *what is attacked, and what is defended?* Black’s queen on h4 has just walked into an attack.',
        shapes: [{ orig: 'f3', dest: 'h4', brush: 'red' }, { orig: 'h4', brush: 'yellow' }],
      },
      {
        fen: 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        text: 'Nothing defends the queen.',
        task: { prompt: 'Win the hanging queen.', solution: ['f3h4'], success: 'Free queen! Always check whether the last move left something en prise.', hint: 'Your knight can reach h4.' },
      },
      {
        fen: '6k1/5ppp/8/8/3r4/8/5PPP/3R2K1 w - - 0 1',
        text: 'Endgames are full of loose pieces too. Count attackers and defenders on d4.',
        task: { prompt: 'Is the black rook defended? Punish it.', solution: ['d1d4'], success: 'Right: nothing protected the rook.', hint: 'Look down the d-file.' },
      },
      {
        fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
        text: 'Your own pieces can hang as well. Here Black’s knight on f6 attacks **both** White’s queen on h5 and the pawn on e4, and neither is defended. Use the *Circle undefended pieces* overlay in Board Lab to practise spotting this.',
        shapes: [{ orig: 'f6', dest: 'h5', brush: 'red' }, { orig: 'f6', dest: 'e4', brush: 'red' }, { orig: 'h5', brush: 'yellow' }, { orig: 'e4', brush: 'yellow' }],
      },
    ],
  },
  {
    id: 'basic-checkmates',
    tier: 1,
    title: 'Basic checkmates: Ladder & K+Q',
    category: 'endgame',
    summary: 'Mate with two rooks and with king and queen, and avoid stalemate.',
    steps: [
      {
        fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1',
        text: 'The **ladder mate**: one rook cuts the king off along a rank (the 7th here), the other gives check on the next rank. The king has nowhere to go.',
        shapes: [{ orig: 'a7', dest: 'h7', brush: 'blue' }, { orig: 'b1', dest: 'b8', brush: 'green' }],
      },
      {
        fen: '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1',
        text: 'The 7th rank is already cut off.',
        task: { prompt: 'Checkmate in one.', solution: ['b1b8'], success: 'Ladder complete: check on the 8th, escape squares covered on the 7th.' },
      },
      {
        fen: '6k1/8/8/8/8/8/R7/1R4K1 w - - 0 1',
        text: 'Now build the ladder yourself: first cut off the 7th rank, then mate on the 8th.',
        task: { prompt: 'Mate in two with the ladder.', solution: ['a2a7', 'g8f8', 'b1b8'], alsoAccept: ['b1b7'], success: 'Cut off, then check — that’s the ladder.', hint: 'Put a rook on the 7th rank first.' },
      },
      {
        fen: '7k/8/6K1/8/8/8/8/1Q6 w - - 0 1',
        text: '**King + Queen**: the queen cannot mate alone. Your king must cover the escape squares (g7, h7) while the queen checks along the edge.',
        task: { prompt: 'Checkmate in one.', solution: ['b1b8'], success: 'The queen covers the back rank, your king covers the rest.' },
      },
      {
        fen: '7k/5K2/8/6Q1/8/8/8/8 w - - 0 1',
        text: '**Stalemate danger!** If the defending king has no legal move but is *not* in check, the game is a draw. Here Qg6?? would stalemate. Several moves mate — find one.',
        shapes: [{ orig: 'g6', brush: 'red' }],
        task: { prompt: 'Checkmate — and don’t stalemate!', solution: ['g5g7'], success: 'Mate, not stalemate. Always check the king has a move after a quiet queen move.' },
      },
    ],
  },
  {
    id: 'forks',
    tier: 2,
    title: 'Forks',
    category: 'tactic',
    summary: 'One piece attacks two targets at once.',
    steps: [
      {
        fen: 'r3k3/1p4p1/8/1N6/8/8/1P4P1/4K3 w - - 0 1',
        text: 'A **fork** attacks two things at once; the opponent can only save one. Knights are the best forkers because their jumps can’t be blocked. Find the square that hits the king *and* the rook.',
        shapes: [{ orig: 'c7', brush: 'green' }],
      },
      {
        fen: 'r3k3/1p4p1/8/1N6/8/8/1P4P1/4K3 w - - 0 1',
        text: 'Check first, then collect.',
        task: { prompt: 'Win the rook with a knight fork.', solution: ['b5c7', 'e8d7', 'c7a8'], success: 'Royal fork: check plus attack wins the rook.', hint: 'Which knight square attacks e8 and a8?' },
      },
      {
        fen: 'r1bqkb1r/pppp1ppp/2n5/4p3/2B1N3/5N2/PPPP1PPP/R1BQK2R b KQkq - 0 5',
        text: 'Pawns fork too. Black has just given up a knight on e4 — on purpose. This is the classic **fork trick**.',
        task: { prompt: 'Win the piece back with a pawn fork.', solution: ['d7d5'], success: '…d5 attacks bishop and knight; Black regains the piece.', hint: 'A central pawn can attack c4 and e4 at once.' },
      },
      {
        fen: '4k3/ppq2ppp/8/8/7b/7P/PP3PP1/3Q2K1 w - - 0 1',
        text: 'The queen forks along lines. Black’s bishop on h4 is loose, and the black king is on an open diagonal.',
        task: { prompt: 'Fork king and bishop with the queen.', solution: ['d1a4', 'e8f8', 'a4h4'], success: 'Check along the diagonal, capture along the rank.', hint: 'Find a check that also sees h4.' },
      },
    ],
  },
  {
    id: 'opposition',
    tier: 2,
    title: 'King & pawn: the opposition',
    category: 'endgame',
    summary: 'Kings facing each other: whoever does NOT have to move holds the key squares.',
    steps: [
      {
        fen: '8/8/3k4/8/3K4/3P4/8/8 w - - 0 1',
        text: 'Kings standing on the same file with one square between them are **in opposition**. The side that must move has to give way. In K+P vs K the attacker wants their king on a **key square** (for this pawn: c5, d5, e5).',
        shapes: [{ orig: 'c5', brush: 'green' }, { orig: 'd5', brush: 'green' }, { orig: 'e5', brush: 'green' }, { orig: 'd4', dest: 'd6', brush: 'blue' }],
      },
      {
        fen: '8/3k4/8/8/3K4/3P4/8/8 b - - 0 1',
        text: 'Now you defend with Black. White’s king wants c5, d5 or e5. Only one move keeps him out: step **in front**, directly opposite the white king.',
        task: { prompt: 'Take the opposition to hold the draw.', solution: ['d7d6'], success: 'Opposition! Wherever White steps, you mirror and the key squares stay covered — a draw.', hint: 'Face the white king with one square between you.' },
      },
      {
        fen: '8/8/3k4/8/3K4/8/3P4/8 w - - 0 1',
        text: 'With the pawn further back the attacker has a **spare tempo**: d3 passes the move, and now Black must give way. Remember: a spare pawn move can win the opposition back.',
        shapes: [{ orig: 'd2', dest: 'd3', brush: 'green' }],
      },
    ],
  },
]

export const CURRICULUM: CurriculumTier[] = [
  {
    tier: 1, title: 'Foundations', range: '0–800',
    topics: [
      { title: 'Opening principles', lessonId: 'opening-principles' },
      { title: 'Hanging pieces', lessonId: 'hanging-pieces' },
      { title: 'Basic checkmates: Ladder & K+Q', lessonId: 'basic-checkmates' },
      { title: 'How the pieces move & piece values' },
    ],
  },
  {
    tier: 2, title: 'Tactics & simple endgames', range: '800–1200',
    topics: [
      { title: 'Forks', lessonId: 'forks' },
      { title: 'King & pawn: the opposition', lessonId: 'opposition' },
      { title: 'Pins & skewers' },
      { title: 'Discovered attacks' },
      { title: 'Basic pawn structures' },
    ],
  },
  {
    tier: 3, title: 'Repertoire & rook endgames', range: '1200–1500',
    topics: [{ title: 'White repertoire: Italian Game' }, { title: 'Black vs 1.e4: Caro-Kann' }, { title: 'Black vs 1.d4: Queen’s Gambit Declined' }, { title: 'Lucena position' }, { title: 'Philidor position' }],
  },
  {
    tier: 4, title: 'Strategy & calculation', range: '1500–1800+',
    topics: [{ title: 'Weak squares & outposts' }, { title: 'Prophylaxis' }, { title: 'Pawn breaks' }, { title: 'Minor-piece endgames' }, { title: 'Calculation drills' }],
  },
]

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id)
