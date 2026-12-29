import { melodyTake } from './melodyPresets.js'
import { presetClips } from './barPresets.js'
import { replaceBarSettings } from './barClipboard.js'

// Build an arrangement only as the audio clock needs it. Keep the current
// and next mix, even when the user selects their entire library for a long song.
export function pairRotation(song, pairs, start, end, scattered = null) {
  const targets = scattered ?? Array.from({ length: end - start + 1 }, (_, i) => start + i)
  const melodies = new Map()
  const mixes = new Map()
  return (cycle) => {
    const { style, preset } = pairs[cycle % pairs.length]
    if (!melodies.has(style)) melodies.set(style, melodyTake(song, style, start, end, scattered))
    const take = melodies.get(style)
    if (!mixes.has(preset)) {
      const clips = presetClips(preset.bars.slice(0, targets.length))
      if (mixes.size >= 2) mixes.delete(mixes.keys().next().value)
      mixes.set(preset, replaceBarSettings(song, targets, clips))
    }
    return { ...take, project: { ...take.project, ...mixes.get(preset) } }
  }
}

export function pairedTakes(song, pairs, start, end, scattered = null) {
  const at = pairRotation(song, pairs, start, end, scattered)
  return pairs.map((_, index) => at(index))
}
