/** Sample positions/games for the Board Lab. Real, well-known material. */
export const SAMPLE_GAMES = [
  {
    name: 'Morphy vs. Duke & Count — "Opera Game" (1858)',
    pgn: `[Event "Paris"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    name: 'Scholar’s Mate trap',
    pgn: `[Event "Trap"]
[Result "1-0"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`,
  },
]

export const SAMPLE_POSITIONS = [
  { name: 'Start position', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
  { name: 'K+Q vs K (mate drill)', fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1' },
  { name: 'Lucena position', fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1' },
  { name: 'Philidor position', fen: '4k3/7r/8/3PK3/8/8/R7/8 b - - 0 1' },
  { name: 'Promotion test', fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1' },
  { name: 'Hanging pieces demo', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4' },
]
