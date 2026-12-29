import test from 'node:test'
import assert from 'node:assert/strict'
import {
  snapshotBars,
  presetClips,
  presetAudition,
  decodeBarPresets,
  encodeBarPresets,
  sameBars,
} from '../src/barPresets.js'
import { sample } from '../src/harmony.js'
import { events } from '../src/audio.js'
import { voicedNotes } from '../src/mix.js'
import { replaceBarSettings } from '../src/barClipboard.js'
import { planPresetImport, decodePresetFile } from '../src/pastePresets.js'

const song = {
  instruments: [73, 25, 34],
  volumes: [0, 0.5, 0.75, 1],
  drums: { kit: 16, pattern: 'sixteen' },
  accompaniment: { chord: 'arpWave', bass: 'octave' },
  barPatterns: { 3: { bass: 'off', drums: 'off' } },
  barMix: { 3: { 0: { volume: 0.33 }, 3: { program: 0 } } },
}
const first = {
  programs: [73, 25, 34, 16],
  volumes: [0, 0.5, 0.75, 1],
  patterns: ['arpWave', 'octave', 'sixteen'],
}
const second = {
  programs: [73, 25, 34, 0],
  volumes: [0.33, 0.5, 0.75, 1],
  patterns: ['arpWave', 'off', 'off'],
}
const preset = { name: '후렴', bars: [first, second] }

test('save resolved settings in timeline order independently of the source', () => {
  const original = structuredClone(song)
  const saved = snapshotBars(original, [3, 1])
  original.volumes[1] = 0
  original.barMix[3][0].volume = 1
  original.barPatterns[3].bass = 'walking'
  assert.deepEqual(saved, preset.bars)
})

test('applied settings stay fixed even for matching defaults and preserve destination song data', () => {
  const target = { ...song, barMix: {}, barPatterns: {}, notes: [], cs: [], bpm: 115 }
  const patch = replaceBarSettings(target, [0, 1, 4], presetClips(preset.bars))
  assert.deepEqual(Object.keys(patch).sort(), ['barMix', 'barPatterns'])
  assert.deepEqual(snapshotBars({ ...patch }, [0, 1, 4]), [first, second, first])
  assert.equal(replaceBarSettings({ ...target, ...patch }, [0, 1, 4], presetClips(preset.bars)), null)
  assert.deepEqual(target.barMix, {})
  const partial = replaceBarSettings(song, [3], presetClips([first]), new Set(['0.volume', '3.pattern']))
  assert.deepEqual(snapshotBars({ ...song, ...partial }, [3]), [
    { ...second, volumes: first.volumes, patterns: ['arpWave', 'off', 'sixteen'] },
  ])
})

test('bar files round-trip only whitelisted fields and reject unrelated options or malformed rows', () => {
  const raw = encodeBarPresets([{ ...preset, notes: [], bars: [{ ...first, cs: [] }, second] }])
  assert.deepEqual(decodeBarPresets('\uFEFF' + raw), [preset])
  assert.throws(() => decodePresetFile(raw))
  for (const value of ['{', 'null', '{}', JSON.stringify({ ...JSON.parse(raw), version: 2 })])
    assert.throws(() => decodeBarPresets(value))
  for (const bar of [
    null,
    {},
    { ...first, patterns: ['off', 'unknown', 'pop'] },
    { ...first, volumes: [-1, 0.2, 0.4, 1] },
    { ...first, programs: [0, 33, 4, 73] },
    { ...first, programs: [0, 4, 33] },
    { ...first, patterns: ['off', 'off'] },
  ]) {
    const presets = [preset, { name: '틀림', bars: [first, bar] }]
    assert.throws(() => decodeBarPresets(JSON.stringify({ ...JSON.parse(raw), presets })))
  }
  for (const bad of [
    { name: '  ' },
    { name: 'a'.repeat(41) },
    { bars: [] },
    { bars: Array(2049).fill(first) },
  ])
    assert.throws(() => encodeBarPresets([{ ...preset, ...bad }]))
})

test('import compares the entire sequence, retaining same-named arrangements', () => {
  const stored = [{ ...preset, bars: [second, first] }]
  const [row] = planPresetImport(stored, [preset], sameBars)
  assert.equal(row.preset.name, '후렴 (2)')
  assert.ok(!row.duplicate)
  assert.ok(planPresetImport([...stored, row.preset], [preset], sameBars)[0].duplicate)
})

test('audition is the applied arrangement on the original musical timeline without edits', () => {
  const target = { ...sample(), ...song, bpm: 93 }
  const before = structuredClone(target)
  const targets = [1, 3, 4, 5, 6]
  const clips = presetClips(preset.bars)
  const fields = new Set(['0.volume', '1.pattern', '2.program', '3.pattern'])
  const { project, from, end } = presetAudition(target, targets, clips, fields)
  assert.equal(from, 4)
  assert.equal(end, 28)
  assert.equal(project.cs, target.cs)
  assert.equal(project.notes, target.notes)
  assert.equal(project.bpm, 93)
  assert.deepEqual(snapshotBars(project, [2]), snapshotBars(target, [2]))
  assert.equal(project.barPatterns[6].drums, 'sixteen')
  assert.equal(project.barPatterns[3].drums, 'off')
  const applied = { ...target, ...replaceBarSettings(target, targets, clips, fields) }
  const notes = (s) => voicedNotes(s, events(s, true))
  assert.deepEqual(notes(project), notes(applied))
  const original = presetAudition(target, targets, clips, fields, true)
  assert.equal(original.project, target)
  assert.equal(original.from, from)
  assert.equal(original.end, end)
  assert.deepEqual(target, before)
})

test('preview handles a partial last bar, melody tails, no change and non-playable ranges', () => {
  const short = { cs: [{ r: 0, q: '', d: 5.25 }], notes: [], bpm: 155 }
  const clips = presetClips([first])
  assert.equal(presetAudition(short, [1], clips).end, 5.25)
  const tail = { ...short, notes: [{ t: 3.5, d: 3.25, p: 65, v: 0.8 }] }
  const { project, from, end } = presetAudition(tail, [1], clips)
  assert.equal(from, 4)
  assert.equal(end, 6.75)
  assert.equal(presetAudition(project, [1], clips).project, project)
  assert.equal(presetAudition(short, [], clips), null)
  assert.equal(presetAudition(short, [2], clips), null)
  assert.equal(presetAudition(short, [0], []), null)
})
