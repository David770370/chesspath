/**
 * Simplified Elo for puzzle rating: each puzzle is an opponent rated at its own rating.
 * Win = clean solve (no wrong move, no hint), as on Lichess. K is larger while provisional.
 */
export interface RatingState {
  rating: number
  games: number
}

export const START_RATING = 800
export const PROVISIONAL_GAMES = 20

export const expectedScore = (player: number, opponent: number) => 1 / (1 + 10 ** ((opponent - player) / 400))

export function updateRating(state: RatingState, puzzleRating: number, win: boolean): RatingState & { delta: number } {
  const k = state.games < PROVISIONAL_GAMES ? 40 : 20
  const delta = Math.round(k * ((win ? 1 : 0) - expectedScore(state.rating, puzzleRating)))
  return { rating: Math.max(100, state.rating + delta), games: state.games + 1, delta }
}
