import { barSettings, parts } from './bars.js'
import { mixAt } from './mix.js'

// The melody track has no accompaniment pattern.
export const pasteKeys = ['program', 'volume', 'pattern']
export const pasteCells = [0, 1, 2, 3].flatMap((track) =>
  pasteKeys
    .filter((key) => track !== 0 || key !== 'pattern')
    .map((key) => ({ track, key, id: track + '.' + key })),
)
export const allPasteFields = new Set(pasteCells.map((cell) => cell.id))

// Capture both the sound and which settings were explicitly chosen.
// A later edit of the source bar must not alter the clipboard.
export function captureBar(s, bar) {
  const { ids, volumes } = mixAt(s, bar)
  const patterns = barSettings(s, bar)
  return {
    source: bar,
    patterns: parts.map((part) => ({
      id: patterns[part],
      custom: s.barPatterns?.[bar]?.[part] != null,
    })),
    tracks: ids.map((program, track) => ({
      program,
      volume: volumes[track],
      customProgram: s.barMix?.[bar]?.[track]?.program != null,
      customVolume: s.barMix?.[bar]?.[track]?.volume != null,
    })),
  }
}

// Selections can be made in either direction or with gaps. The clipboard
// always follows the timeline, independent of click order.
export function captureBars(s, sources) {
  return [...sources].sort((a, b) => a - b).map((bar) => captureBar(s, bar))
}

// A single destination starts one full pass. Longer explicit selections
// cycle in timeline order, including a partial final pass if needed.
export function pastePlan(clipboard, selected, count) {
  if (!clipboard?.length || !selected.length) return { targets: [] }
  const size = clipboard.length
  let targets = selected
  if (size > 1) {
    if (selected.length === 1) {
      targets = Array.from({ length: size }, (_, i) => selected[0] + i)
    } else if (selected.length >= size) {
      targets = [...selected].sort((a, b) => a - b)
    } else {
      return { targets: [], error: '시작 마디 하나 또는 ' + size + '개 이상의 마디를 선택하세요.' }
    }
  }
  if (targets.some((bar) => bar < 0 || bar >= count)) {
    const last = count - size + 1
    return {
      targets: [],
      error:
        last > 0
          ? '남은 마디가 부족해요. ' + last + '마디 또는 그 앞에서 시작하세요.'
          : '붙여넣으려면 ' + (size - count) + '개 마디가 더 필요해요.',
    }
  }
  return {
    targets,
    repeating: size > 1 && targets.length > size,
    cycles: Math.floor(targets.length / size),
    remainder: targets.length % size,
  }
}

// Keep inherited values linked unless the defaults changed after copying.
function settingsRow(s, clip) {
  const patterns = {},
    mix = {}
  if (clip) {
    const defaults = barSettings(s, null)
    const { ids, volumes } = mixAt(s)
    clip.patterns.forEach(({ id, custom }, i) => {
      const part = parts[i]
      if (custom || id !== defaults[part]) patterns[part] = id
    })
    clip.tracks.forEach(({ program, volume, customProgram, customVolume }, i) => {
      const fields = {}
      if (customProgram || program !== ids[i]) fields.program = program
      if (customVolume || volume !== volumes[i]) fields.volume = volume
      if (Object.keys(fields).length) mix[i] = fields
    })
  }

  return { patterns, mix }
}

// Clone the two maps only once. Each destination gets its own independent
// settings even when a sequence is repeated across the phrase.
export function replaceBarSettings(s, targets, clip = null, selected = allPasteFields) {
  const cells = pasteCells.filter(({ id }) => selected.has(id))
  if (!cells.length) return null
  const bars = typeof targets === 'number' ? [targets] : [...targets]
  const snapshots = Array.isArray(clip) ? clip : [clip]
  if (!snapshots.length || bars.length < snapshots.length) return null
  const rows = snapshots.map((snapshot) => settingsRow(s, snapshot))
  let patch = null
  for (const [index, bar] of bars.entries()) {
    const source = rows[index % rows.length]
    const patterns = { ...s.barPatterns?.[bar] }
    const mix = { ...s.barMix?.[bar] }
    let changed = false
    for (const { track, key } of cells) {
      if (key === 'pattern') {
        const part = parts[track - 1]
        const value = source.patterns[part]
        if (value === patterns[part]) continue
        if (value == null) delete patterns[part]
        else patterns[part] = value
      } else {
        const value = source.mix[track]?.[key]
        if (value === mix[track]?.[key]) continue
        const fields = { ...mix[track] }
        if (value == null) delete fields[key]
        else fields[key] = value
        if (Object.keys(fields).length) mix[track] = fields
        else delete mix[track]
      }
      changed = true
    }
    if (!changed) continue
    patch ??= { barPatterns: { ...s.barPatterns }, barMix: { ...s.barMix } }
    if (Object.keys(patterns).length) patch.barPatterns[bar] = patterns
    else delete patch.barPatterns[bar]
    if (Object.keys(mix).length) patch.barMix[bar] = mix
    else delete patch.barMix[bar]
  }
  return patch
}

export function barNumbers(bars) {
  if (!bars.length) return ''
  const first = bars[0] + 1,
    last = bars.at(-1) + 1
  if (first === last) return first + '마디'
  if (last - first + 1 === bars.length) return first + '~' + last + '마디'
  if (bars.length > 5) return first + '마디 외 ' + (bars.length - 1) + '개'
  return bars.map((i) => i + 1).join('·') + '마디'
}
