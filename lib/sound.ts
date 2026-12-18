/** Zvuky generované přes Web Audio – žádné soubory ke stažení. */
let ctx: AudioContext | null = null

/** Musí se zavolat z kliknutí (iOS/Android jinak zvuk zablokují). */
export function unlockAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    ctx = null
  }
}

function tone(freq: number, start: number, duration: number, type: OscillatorType = 'sine', gain = 0.18) {
  if (!ctx) return
  const t0 = ctx.currentTime + start
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  osc.connect(g).connect(ctx.destination)
  osc.start(t0)
  osc.stop(t0 + duration + 0.05)
}

export function playTick(final = false) {
  tone(final ? 880 : 520, 0, 0.18, 'square', 0.08)
}

export function playFanfare() {
  const notes = [523.25, 659.25, 783.99, 1046.5]
  notes.forEach((f, i) => tone(f, i * 0.12, 0.35, 'triangle', 0.2))
  tone(1046.5, 0.5, 0.8, 'triangle', 0.16)
  tone(1318.5, 0.5, 0.8, 'sine', 0.08)
}

export function playBuzzer() {
  tone(140, 0, 0.6, 'sawtooth', 0.12)
  tone(110, 0.25, 0.7, 'sawtooth', 0.12)
}

export function playBoop() {
  tone(660, 0, 0.12, 'sine', 0.12)
  tone(440, 0.1, 0.18, 'sine', 0.12)
}

export function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* nepodporováno */
  }
}
