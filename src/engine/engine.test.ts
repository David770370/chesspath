import { afterAll, describe, expect, it } from 'vitest'
import { Engine } from './engine'
import { nodeTransport } from './nodeTransport'
import { parseBestmove, parseInfo } from './uci'

describe('UCI parsing', () => {
  it('parses info lines with multipv, mate and bounds', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 1 nps 2 time 3 pv e7e5 g1f3')).toEqual({ multipv: 2, depth: 12, score: { cp: -35 }, pv: ['e7e5', 'g1f3'] })
    expect(parseInfo('info depth 5 score mate 3 pv h5f7 e8e7 f7e7')).toMatchObject({ score: { mate: 3 }, multipv: 1 })
    expect(parseInfo('info depth 10 score cp 20 lowerbound nodes 1 pv e2e4')).toBeNull()
    expect(parseInfo('info string NNUE evaluation')).toBeNull()
    expect(parseBestmove('bestmove e2e4 ponder e7e5')).toBe('e2e4')
    expect(parseBestmove('bestmove (none)')).toBeNull()
    expect(parseBestmove('info depth 1')).toBeUndefined()
  })
})

describe('Engine (real Stockfish 19 lite, Node)', () => {
  const engine = new Engine(nodeTransport())
  afterAll(() => engine.terminate())

  it('finds mate in one and reports it from the side to move', async () => {
    const r = await engine.analyse('7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', { depth: 8 })
    expect(r.bestmove).toBe('b1b8')
    expect(r.lines[0].score).toEqual({ mate: 1 })
  })
  it('serialises concurrent requests and supports multipv', async () => {
    const [a, b] = await Promise.all([
      engine.analyse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { depth: 8, multipv: 3 }),
      engine.analyse('rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', { depth: 10 }),
    ])
    expect(a.lines).toHaveLength(3)
    expect(b.bestmove).toBe('f3h4')
    expect(b.lines).toHaveLength(1)
  })
  it('answers terminal positions without searching', async () => {
    const mated = await engine.analyse('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')
    expect(mated).toMatchObject({ bestmove: null, lines: [{ score: { mate: 0 } }] })
  })
})
