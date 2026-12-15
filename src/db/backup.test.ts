import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { exportBackup, importBackup, parseBackup, summarize } from './backup'
import { getOrCreateSession, getProfile, recordDrillResult, recordRatedAttempt } from './repo'
import { importGame } from './games'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('progress backup', () => {
  it('round-trips all progress through JSON and replaces what was on the device', async () => {
    await getOrCreateSession('2026-03-01')
    const p = (await db.puzzles.toArray())[0]
    await recordRatedAttempt(p.id, { solved: true, firstTry: true, usedHint: false, ms: 5000 })
    await recordDrillResult('kqk', true)
    await importGame({ pgn: '1. e4 e5 2. Nf3 Nc6', userColor: 'w' })
    const ratingBefore = (await getProfile()).puzzleRating.rating
    const json = JSON.stringify(await exportBackup())

    // A different device with its own unrelated progress
    await db.delete()
    await db.open()
    await getOrCreateSession('2026-05-05')
    await recordDrillResult('krk', false)

    const b = parseBackup(json)
    expect(summarize(b)).toMatchObject({ games: 1, rating: ratingBefore })
    await importBackup(b)
    expect((await getProfile()).puzzleRating.rating).toBe(ratingBefore)
    expect(await db.sessions.toCollection().primaryKeys()).toEqual(['2026-03-01'])
    expect(await db.drillProgress.toCollection().primaryKeys()).toEqual(['kqk'])
    expect(await db.games.count()).toBe(1)
    expect(await db.puzzles.count()).toBeGreaterThan(100) // catalogue still there
    expect(await db.attempts.count()).toBeGreaterThan(0)
  })

  it('rejects files that are not ChessPath backups, or from a newer version', () => {
    expect(() => parseBackup('hello')).toThrow(/not valid JSON/)
    expect(() => parseBackup('{"app":"other"}')).toThrow(/isn’t a ChessPath backup/)
    expect(() => parseBackup(JSON.stringify({ app: 'chesspath', format: 2, tables: {} }))).toThrow(/newer version/)
    expect(() => parseBackup(JSON.stringify({ app: 'chesspath', format: 1, schemaVersion: 1, tables: {} }))).toThrow(/incomplete/)
  })
})
