import { names, pc } from './harmony.js'

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
export const pitch = (p) => names[pc(p)] + (Math.floor(p / 12) - 1)
export const snap = (t, step) => Math.round(t / step) * step
export const startOfCell = (t, step, total) => clamp(Math.floor(t / step) * step, 0, total - step)

// Preserve the user's timing on MIDI notes when changing just the pitch.
export function dragNote({ mode, original, beat, row }, now, p, step, total) {
  const n = original
  if (mode === 'draw') {
    const cell = startOfCell(now, step, total)
    return { ...n, t: Math.min(cell, n.t), d: Math.abs(cell - n.t) + step }
  }
  if (mode === 'resize') {
    const end = snap(n.t + n.d + now - beat, step)
    return { ...n, d: Math.min(total - n.t, Math.max(step, end - n.t)) }
  }
  const delta = snap(now - beat, step)
  return {
    ...n,
    p: clamp(n.p + p - row, 0, 127),
    t: delta === 0 ? n.t : clamp(snap(n.t + delta, step), 0, total - n.d),
  }
}

export function updateNotes(notes, previous, next) {
  if (previous === next) return notes
  const result = notes.filter((n) => n !== previous)
  if (next) {
    // Overlapping key presses of the same pitch have ambiguous note-off events in MIDI.
    if (result.some((n) => n.p === next.p && n.t < next.t + next.d - 1e-8 && next.t < n.t + n.d - 1e-8))
      return null
    result.push(next)
    result.sort((a, b) => a.t - b.t || a.p - b.p)
  }
  return result
}
