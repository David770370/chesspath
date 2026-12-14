/** Module D: sparring partners calibrated by Elo. Every move comes from Maia-3 conditioned on `elo`. */
export interface Bot {
  id: string
  name: string
  elo: number
  avatar: string
  style: string
}

export const BOTS: Bot[] = [
  { id: 'maia-700', name: 'Pip', elo: 700, avatar: '🐣', style: 'Just learned how the pieces move. Leaves things hanging and misses tactics — punish it!' },
  { id: 'maia-1000', name: 'Rosa', elo: 1000, avatar: '🌹', style: 'Knows the basics and sets simple traps, but still drops material under pressure.' },
  { id: 'maia-1300', name: 'Kai', elo: 1300, avatar: '🦊', style: 'A solid club beginner: develops well, spots most one-move threats.' },
  { id: 'maia-1600', name: 'Mira', elo: 1600, avatar: '🦉', style: 'Plays real plans and punishes loose pieces. Endgames are still shaky.' },
  { id: 'maia-1900', name: 'Viktor', elo: 1900, avatar: '🐺', style: 'A strong club player. Positional, patient, rarely blunders.' },
]

export const botById = (id: string) => BOTS.find((b) => b.id === id)
