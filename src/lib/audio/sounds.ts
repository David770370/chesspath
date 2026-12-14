/**
 * Tiny synthesized sound set (Web Audio API). No audio files to ship or license;
 * each effect is a few short oscillator/noise envelopes.
 */
import type { Move } from 'chess.js'

export type SoundName = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'gameEnd' | 'illegal' | 'success'

const STORAGE_KEY = 'chesspath.soundEnabled'

let ctx: AudioContext | null = null
let enabled = typeof localStorage === 'undefined' || localStorage.getItem(STORAGE_KEY) !== '0'

export const isSoundEnabled = () => enabled
export function setSoundEnabled(on: boolean) {
  enabled = on
  try {
    localStorage.setItem(STORAGE_KEY, on ? '1' : '0')
  } catch {
    /* storage unavailable: keep in-memory value */
  }
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function tone(ac: AudioContext, freq: number, start: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(gain, start + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(g).connect(ac.destination)
  osc.start(start)
  osc.stop(start + dur + 0.02)
}

/** Short filtered noise burst: the "wood" of a piece landing. */
function knock(ac: AudioContext, start: number, dur: number, gain: number, cutoff: number) {
  const len = Math.ceil(ac.sampleRate * dur)
  const buf = ac.createBuffer(1, len, ac.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3
  const src = ac.createBufferSource()
  src.buffer = buf
  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  const g = ac.createGain()
  g.gain.value = gain
  src.connect(filter).connect(g).connect(ac.destination)
  src.start(start)
}

export function playSound(name: SoundName) {
  if (!enabled) return
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  switch (name) {
    case 'move':
      knock(ac, t, 0.08, 0.9, 1800)
      tone(ac, 220, t, 0.06, 0.15, 'triangle')
      break
    case 'capture':
      knock(ac, t, 0.12, 1.2, 2600)
      tone(ac, 160, t, 0.1, 0.25, 'triangle')
      knock(ac, t + 0.05, 0.06, 0.5, 1400)
      break
    case 'castle':
      knock(ac, t, 0.07, 0.8, 1800)
      knock(ac, t + 0.09, 0.07, 0.8, 1600)
      break
    case 'check':
      knock(ac, t, 0.08, 0.9, 2000)
      tone(ac, 880, t, 0.12, 0.12, 'square')
      tone(ac, 660, t + 0.1, 0.14, 0.1, 'square')
      break
    case 'promote':
      knock(ac, t, 0.08, 0.9, 1800)
      ;[523, 659, 784].forEach((f, i) => tone(ac, f, t + i * 0.06, 0.15, 0.12))
      break
    case 'gameEnd':
      ;[392, 523, 659, 784].forEach((f, i) => tone(ac, f, t + i * 0.12, 0.35, 0.12))
      break
    case 'success':
      tone(ac, 660, t, 0.1, 0.12)
      tone(ac, 990, t + 0.08, 0.18, 0.12)
      break
    case 'illegal':
      tone(ac, 140, t, 0.18, 0.2, 'sawtooth')
      break
  }
}

/** Pick the most informative sound for a played move. */
export function soundForMove(move: Move, opts: { givesCheck: boolean; gameOver: boolean }): SoundName {
  if (opts.gameOver) return 'gameEnd'
  if (opts.givesCheck) return 'check'
  if (move.isPromotion()) return 'promote'
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'castle'
  if (move.isCapture()) return 'capture'
  return 'move'
}
