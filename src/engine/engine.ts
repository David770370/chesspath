import { Chess } from 'chess.js'
import { parseBestmove, parseInfo, type AnalysisResult, type PvLine } from './uci'

/** Anything that speaks UCI line-by-line: a Web Worker in the browser, a child process in tests. */
export interface Transport {
  post(cmd: string): void
  listen(cb: (line: string) => void): void
  terminate(): void
}

export interface AnalyseOptions {
  depth?: number
  movetime?: number
  multipv?: number
  signal?: AbortSignal
}

interface Job {
  fen: string
  opts: AnalyseOptions
  resolve: (r: AnalysisResult) => void
  reject: (e: Error) => void
}

/**
 * Serialises UCI searches over one engine instance. Each `analyse` call waits its turn,
 * so callers never see another search's output.
 */
export class Engine {
  private waiters: ((line: string) => void)[] = []
  private queue: Job[] = []
  private busy = false
  private ready: Promise<void>
  private multipv = 1
  private transport: Transport

  constructor(transport: Transport) {
    this.transport = transport
    transport.listen((line) => {
      for (const w of [...this.waiters]) w(line)
    })
    this.ready = (async () => {
      transport.post('uci')
      await this.until((l) => l === 'uciok')
      transport.post('setoption name Hash value 32')
      await this.isReady()
    })()
  }

  private until(pred: (l: string) => boolean, onLine?: (l: string) => void): Promise<string> {
    return new Promise((resolve) => {
      const w = (l: string) => {
        onLine?.(l)
        if (pred(l)) {
          this.waiters = this.waiters.filter((x) => x !== w)
          resolve(l)
        }
      }
      this.waiters.push(w)
    })
  }

  private async isReady() {
    this.transport.post('isready')
    await this.until((l) => l === 'readyok')
  }

  analyse(fen: string, opts: AnalyseOptions = {}): Promise<AnalysisResult> {
    return new Promise((resolve, reject) => {
      this.queue.push({ fen, opts, resolve, reject })
      void this.pump()
    })
  }

  /** Engine's best reply at full strength. */
  async bestMove(fen: string, opts: AnalyseOptions = { movetime: 800 }) {
    return (await this.analyse(fen, opts)).bestmove
  }

  private async pump() {
    if (this.busy) return
    const job = this.queue.shift()
    if (!job) return
    this.busy = true
    try {
      await this.ready
      job.resolve(await this.run(job))
    } catch (e) {
      job.reject(e as Error)
    } finally {
      this.busy = false
      void this.pump()
    }
  }

  private async run({ fen, opts }: Job): Promise<AnalysisResult> {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    // Terminal positions: UCI engines give no useful line, so answer directly.
    const chess = new Chess(fen)
    if (chess.isGameOver()) {
      const lines: PvLine[] = chess.isCheckmate() ? [{ multipv: 1, depth: 0, score: { mate: 0 }, pv: [] }] : [{ multipv: 1, depth: 0, score: { cp: 0 }, pv: [] }]
      return { fen, depth: 0, lines, bestmove: null }
    }
    const multipv = opts.multipv ?? 1
    if (multipv !== this.multipv) {
      this.transport.post(`setoption name MultiPV value ${multipv}`)
      this.multipv = multipv
      await this.isReady()
    }
    const lines = new Map<number, PvLine>()
    const onAbort = () => this.transport.post('stop')
    opts.signal?.addEventListener('abort', onAbort, { once: true })
    this.transport.post(`position fen ${fen}`)
    this.transport.post(opts.movetime ? `go movetime ${opts.movetime}` : `go depth ${opts.depth ?? 12}`)
    let best: string | null = null
    await this.until(
      (l) => parseBestmove(l) !== undefined,
      (l) => {
        const info = parseInfo(l)
        if (info) lines.set(info.multipv, info)
        const bm = parseBestmove(l)
        if (bm !== undefined) best = bm
      },
    )
    opts.signal?.removeEventListener('abort', onAbort)
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const sorted = [...lines.values()].sort((a, b) => a.multipv - b.multipv)
    return { fen, depth: sorted[0]?.depth ?? 0, lines: sorted, bestmove: best ?? sorted[0]?.pv[0] ?? null }
  }

  terminate() {
    this.queue.forEach((j) => j.reject(new Error('Engine terminated')))
    this.queue = []
    this.transport.terminate()
  }
}

export function workerTransport(url: string): Transport {
  const worker = new Worker(url)
  return {
    post: (cmd) => worker.postMessage(cmd),
    listen: (cb) => {
      worker.onmessage = (e: MessageEvent) => {
        if (typeof e.data === 'string') cb(e.data)
      }
    },
    terminate: () => worker.terminate(),
  }
}

let shared: Engine | null = null
/** One lazily-created Stockfish worker for the whole app (analysis, coaching, endgames). */
export function getEngine(): Engine {
  shared ??= new Engine(workerTransport(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`))
  return shared
}
