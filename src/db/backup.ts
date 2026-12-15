import { db } from './db'
import { ensureSeeded } from './repo'

/**
 * Progress backup: everything the user has earned (SRS cards, attempts, lessons, Woodpecker sets,
 * daily sessions, streak/rating, games with their reviews, endgame progress) as one JSON document.
 * The built-in puzzle catalogue isn't included — every install already has it.
 * Used to move progress between the website, the iPhone app and other devices.
 */
export const BACKUP_TABLES = ['srsItems', 'attempts', 'lessonProgress', 'woodpeckerSets', 'sessions', 'profile', 'games', 'drillProgress'] as const
type TableName = (typeof BACKUP_TABLES)[number]
const LOCAL_KEYS = ['chesspath.botGame', 'chesspath.soundEnabled']

export interface Backup {
  app: 'chesspath'
  format: 1
  schemaVersion: number
  exportedAt: string
  tables: Record<TableName, unknown[]>
  local: Record<string, string>
}

export async function exportBackup(): Promise<Backup> {
  const tables = {} as Backup['tables']
  await db.transaction('r', BACKUP_TABLES.map((t) => db[t]), async () => {
    for (const t of BACKUP_TABLES) tables[t] = await db[t].toArray()
  })
  const local: Record<string, string> = {}
  if (typeof localStorage !== 'undefined')
    for (const k of LOCAL_KEYS) {
      const v = localStorage.getItem(k)
      if (v !== null) local[k] = v
    }
  return { app: 'chesspath', format: 1, schemaVersion: db.verno, exportedAt: new Date().toISOString(), tables, local }
}

export function summarize(b: Backup) {
  const profile = b.tables.profile[0] as { streak?: { current?: number }; puzzleRating?: { rating?: number } } | undefined
  return {
    exportedAt: b.exportedAt,
    cards: b.tables.srsItems.length,
    games: b.tables.games.length,
    sessions: b.tables.sessions.length,
    streak: profile?.streak?.current ?? 0,
    rating: profile?.puzzleRating?.rating ?? null,
  }
}

/** Parse and validate a backup file's text. Throws a readable error. */
export function parseBackup(text: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(text.trim())
  } catch {
    throw new Error('That isn’t a ChessPath backup (the text is not valid JSON).')
  }
  const b = data as Partial<Backup>
  if (!b || b.app !== 'chesspath' || typeof b.tables !== 'object' || !b.tables) throw new Error('That isn’t a ChessPath backup.')
  if (b.format !== 1) throw new Error('This backup comes from a newer version of ChessPath. Update the app, then try again.')
  if ((b.schemaVersion ?? 0) > db.verno) throw new Error('This backup comes from a newer version of ChessPath. Update the app, then try again.')
  for (const t of BACKUP_TABLES) if (!Array.isArray(b.tables[t])) throw new Error(`The backup is incomplete (missing “${t}”).`)
  return b as Backup
}

/** Replace all progress on this device with the backup (one transaction: all or nothing). */
export async function importBackup(b: Backup) {
  await db.transaction('rw', BACKUP_TABLES.map((t) => db[t]), async () => {
    for (const t of BACKUP_TABLES) {
      await db[t].clear()
      // Rows come from our own export; Dexie validates keys on insert.
      await (db[t] as unknown as { bulkPut: (rows: unknown[]) => Promise<unknown> }).bulkPut(b.tables[t])
    }
  })
  if (typeof localStorage !== 'undefined') {
    for (const k of LOCAL_KEYS) localStorage.removeItem(k)
    for (const [k, v] of Object.entries(b.local ?? {})) if (LOCAL_KEYS.includes(k)) localStorage.setItem(k, v)
  }
  await ensureSeeded()
}

export const backupFileName = (d = new Date()) => `chesspath-backup-${d.toISOString().slice(0, 10)}.json`
