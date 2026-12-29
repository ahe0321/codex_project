import { chordPatterns, bassPatterns, patternsOf } from './accompaniment.js'
import { drumEvents, drumsOf, grooves } from './drums.js'
import { lengthOf, noteEnd } from './harmony.js'

// The keys are zero-based measure numbers on the timeline, independent of
// chord indices. A missing part follows the phrase default, even after edits.
export const parts = ['chord', 'bass', 'drums']
const choices = {
  chord: new Set(['off', ...chordPatterns.map(([id]) => id)]),
  bass: new Set(['off', ...bassPatterns.map(([id]) => id)]),
  drums: grooves,
}
export function validBars(bars) {
  if (bars == null) return true
  return (
    typeof bars === 'object' &&
    !Array.isArray(bars) &&
    Object.entries(bars).every(
      ([key, row]) =>
        String(+key) === key &&
        Number.isInteger(+key) &&
        +key >= 0 &&
        +key < 2048 &&
        row !== null &&
        typeof row === 'object' &&
        !Array.isArray(row) &&
        Object.entries(row).every(([part, id]) => parts.includes(part) && choices[part].has(id)),
    )
  )
}
export function barSettings(s, bar) {
  const base = { ...patternsOf(s), drums: drumsOf(s).pattern }
  return bar == null ? base : { ...base, ...s.barPatterns?.[bar] }
}
export function changeBar(s, bar, part, id) {
  const bars = { ...s.barPatterns }
  const row = { ...bars[bar] }
  if (part == null) delete bars[bar]
  else {
    if (id === '') delete row[part]
    else row[part] = id
    if (Object.keys(row).length) bars[bar] = row
    else delete bars[bar]
  }
  return bars
}
export function hasDrums(s) {
  const base = drumsOf(s).pattern
  if (!s.barPatterns) return base !== 'off'
  const end = Math.max(lengthOf(s.cs), noteEnd(s.notes))
  for (let i = 0; i * 4 < end; i++) if ((s.barPatterns[i]?.drums ?? base) !== 'off') return true
  return false
}
export function arrangedDrums(s, from, end) {
  const base = drumsOf(s).pattern
  if (!s.barPatterns) return drumEvents(base, from, end)
  const notes = []
  for (let i = Math.floor(from / 4); i * 4 < end; i++) {
    const pattern = s.barPatterns[i]?.drums ?? base
    if (pattern !== 'off')
      notes.push(...drumEvents(pattern, Math.max(i * 4, from), Math.min(i * 4 + 4, end)))
  }
  return notes
}
