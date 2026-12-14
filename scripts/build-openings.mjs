// Builds src/data/openings.json from the lichess-org/chess-openings TSVs (CC0).
// Keyed by EPD (FEN without move counters) so transpositions are recognised.
// Usage: node scripts/build-openings.mjs <path-to-chess-openings-checkout>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'

const dir = process.argv[2]
const out = {}
let n = 0
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const [, ...rows] = readFileSync(join(dir, `${f}.tsv`), 'utf8').trim().split('\n')
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t')
    const c = new Chess()
    c.loadPgn(pgn)
    const epd = c.fen().split(' ').slice(0, 4).join(' ')
    // Several lines can reach one position; keep the most specific (longest) name.
    if (!out[epd] || name.length > out[epd][1].length) out[epd] = [eco, name]
    n++
  }
}
writeFileSync(new URL('../src/data/openings.json', import.meta.url), JSON.stringify(out))
console.log(`${n} openings -> ${Object.keys(out).length} positions`)
