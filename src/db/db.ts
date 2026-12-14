import Dexie, { type EntityTable } from 'dexie'
import type { Puzzle } from '../lib/puzzles/lichess'
import type { SRSItem, ReviewResult } from '../lib/srs/types'
import type { DailyPlan, SessionProgress } from '../lib/daily/plan'
import type { RatingState } from '../lib/rating/elo'
import type { StreakState } from '../lib/streak'
import type { DayKey } from '../lib/dates'
import type { GameAnalysis } from '../lib/analysis/review'
import type { Color } from 'chess.js'

/*
 * Offline-first persistence (IndexedDB via Dexie). Every table has a string/number primary key
 * and plain-JSON rows with ISO day strings, so each maps 1:1 to a Postgres table later
 * (e.g. Supabase) with a user_id column added.
 */

export interface PuzzleRow extends Puzzle {}

export interface AttemptRow extends ReviewResult {
  id?: number
  /** SRS id (e.g. `puzzle:abc12`) or catalog puzzle id for rated attempts. */
  itemId: string
  date: DayKey
  at: number
  context: 'warmup' | 'reviews' | 'sprint' | 'woodpecker' | 'rated' | 'lesson'
  ratingDelta?: number
}

export interface LessonProgressRow {
  lessonId: string
  completedAt: number
  timesCompleted: number
}

export interface WoodpeckerCycle {
  cycle: number
  /** Next puzzle index to solve in this cycle. */
  index: number
  elapsedMs: number
  mistakes: number
  startedAt?: number
  completedAt?: number
}

export interface WoodpeckerSetRow {
  id: string
  name: string
  createdAt: number
  puzzleIds: string[]
  ratingMin: number
  ratingMax: number
  currentCycle: number
  totalCycles: number
  cycles: WoodpeckerCycle[]
  status: 'active' | 'complete' | 'archived'
}

export interface DailySessionRow {
  date: DayKey
  plan: DailyPlan
  progress: SessionProgress
  createdAt: number
  completedAt?: number
}

export interface GameRow {
  id: string
  createdAt: number
  source: 'import' | 'board' | 'bot'
  pgn: string
  white: string
  black: string
  result: string
  date?: string
  /** Which side the user played (reviews, accuracy and blunders are about this side). */
  userColor: Color
  plies: number
  analysis?: GameAnalysis
  /** SRS ids of blunder cards created from this game. */
  blunderCards?: string[]
  /** Bot metadata (Milestone 4). */
  bot?: { elo: number }
}

export interface DrillProgressRow {
  drillId: string
  attempts: number
  successes: number
  lastResult?: 'success' | 'fail'
  lastAt?: number
}

export interface ProfileRow {
  id: 'me'
  puzzleRating: RatingState
  streak: StreakState
  createdAt: number
  dataVersion: number
}

export class ChessPathDB extends Dexie {
  puzzles!: EntityTable<PuzzleRow, 'id'>
  srsItems!: EntityTable<SRSItem, 'id'>
  attempts!: EntityTable<AttemptRow, 'id'>
  lessonProgress!: EntityTable<LessonProgressRow, 'lessonId'>
  woodpeckerSets!: EntityTable<WoodpeckerSetRow, 'id'>
  sessions!: EntityTable<DailySessionRow, 'date'>
  profile!: EntityTable<ProfileRow, 'id'>
  games!: EntityTable<GameRow, 'id'>
  drillProgress!: EntityTable<DrillProgressRow, 'drillId'>

  constructor(name = 'chesspath') {
    super(name)
    this.version(1).stores({
      puzzles: 'id, rating',
      srsItems: 'id, category, nextReviewDate, source.ref',
      attempts: '++id, itemId, date, context',
      lessonProgress: 'lessonId',
      woodpeckerSets: 'id, status, createdAt',
      sessions: 'date',
      profile: 'id',
    })
    // v2 (Milestone 3): games for review/blunder extraction, endgame drill progress.
    this.version(2).stores({
      games: 'id, createdAt, source',
      drillProgress: 'drillId',
    })
  }
}

export const db = new ChessPathDB()
