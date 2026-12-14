import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { CURRICULUM, LESSONS } from './lessons'
import { checkFen, parseUci } from '../lib/chess/logic'

/** A FEN is only usable if the side NOT to move isn't in check (chess.js doesn't validate this). */
function oppositeSideInCheck(fen: string) {
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  return new Chess(parts.join(' ')).isCheck()
}

describe('curriculum lessons', () => {
  it('has the 5 starter lessons, all linked from the tree', () => {
    expect(LESSONS).toHaveLength(5)
    const linked = CURRICULUM.flatMap((t) => t.topics.map((x) => x.lessonId)).filter(Boolean)
    expect(linked.sort()).toEqual(LESSONS.map((l) => l.id).sort())
  })
  for (const lesson of LESSONS) {
    it(`${lesson.id}: positions are legal and exercises replay`, () => {
      expect(lesson.steps.some((s) => s.task)).toBe(true)
      for (const step of lesson.steps) {
        expect(checkFen(step.fen)).toEqual({ ok: true })
        expect(oppositeSideInCheck(step.fen), step.fen).toBe(false)
        if (!step.task) continue
        const c = new Chess(step.fen)
        for (const u of step.task.solution) c.move(parseUci(u)!)
        for (const alt of step.task.alsoAccept ?? []) expect(() => new Chess(step.fen).move(parseUci(alt)!)).not.toThrow()
        if (/mate/i.test(step.task.prompt)) expect(c.isCheckmate()).toBe(true)
      }
    })
  }
})
