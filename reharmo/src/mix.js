import { instrumentsOf, programs } from './instruments.js'
import { DRUM, kits, drumsOf } from './drums.js'

export const defaultVolumes = [0.8, 0.6, 0.6, 0.72]
const level = (v) => Number.isFinite(v) && v >= 0 && v <= 1
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const validProgram = (track, p) => (track === DRUM ? kits : programs).has(p)

export function validMix(s) {
  if (
    s.volumes != null &&
    (!Array.isArray(s.volumes) || s.volumes.length !== 4 || !s.volumes.every(level))
  )
    return false
  if (s.barMix == null) return true
  return (
    record(s.barMix) &&
    Object.entries(s.barMix).every(
      ([bar, row]) =>
        Number.isInteger(+bar) &&
        +bar >= 0 &&
        +bar < 2048 &&
        String(+bar) === bar &&
        record(row) &&
        Object.entries(row).every(
          ([part, fields]) =>
            /^[0-3]$/.test(part) &&
            record(fields) &&
            Object.entries(fields).every(([key, v]) =>
              key === 'volume' ? level(v) : key === 'program' && validProgram(+part, v),
            ),
        ),
    )
  )
}
// Program numbers are unmodified GM IDs, including the percussion kit.
export function mixAt(s, bar = null) {
  const row = bar == null ? null : s.barMix?.[bar]
  const ids = [...instrumentsOf(s), drumsOf(s).kit]
  const volumes = s.volumes ?? defaultVolumes
  if (!row) return { ids, volumes }
  return {
    ids: ids.map((v, i) => row[i]?.program ?? v),
    volumes: volumes.map((v, i) => row[i]?.volume ?? v),
  }
}
export function mixPatch(s, bar, track, key, value) {
  if (bar == null) {
    if (key === 'volume') {
      const volumes = [...(s.volumes ?? defaultVolumes)]
      volumes[track] = value
      return { volumes }
    }
    if (track === DRUM) return { drums: { ...drumsOf(s), kit: value } }
    const instruments = [...instrumentsOf(s)]
    instruments[track] = value
    return { instruments }
  }
  const barMix = { ...s.barMix }
  const row = { ...barMix[bar] }
  const fields = { ...row[track] }
  if (value == null) delete fields[key]
  else fields[key] = value
  if (Object.keys(fields).length) row[track] = fields
  else delete row[track]
  if (Object.keys(row).length) barMix[bar] = row
  else delete barMix[bar]
  return { barMix }
}

// Reattack a sustained pitch only at a program change. Volume moves on the
// channel itself, so even a note held across several bars keeps its attack.
export function voicedNotes(s, notes, mergeBass = false) {
  const base = mixAt(s).ids
  const result = []
  for (const n of notes) {
    if (n.track > DRUM) {
      result.push(n)
      continue
    }
    const track = mergeBass && n.track === 2 ? 1 : n.track
    const programAt = (bar) => s.barMix?.[bar]?.[track]?.program ?? base[track]
    let bar = Math.floor(n.t / 4)
    let program = programAt(bar)
    let t = n.t
    const end = n.t + n.d
    if (n.track !== DRUM && s.barMix) {
      for (bar++; bar * 4 < end; bar++) {
        const next = programAt(bar)
        if (next === program) continue
        result.push({ ...n, t, d: bar * 4 - t, program })
        program = next
        t = bar * 4
      }
    }
    result.push({ ...n, t, d: t === n.t ? n.d : end - t, program })
  }
  return result.sort((a, b) => a.t - b.t)
}
