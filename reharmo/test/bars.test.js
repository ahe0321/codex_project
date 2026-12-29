import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMidi } from 'midi-file'
import { sample, chord, transpose } from '../src/harmony.js'
import { events, encode, decode } from '../src/audio.js'
import { accompaniment } from '../src/accompaniment.js'
import { barSettings, validBars, changeBar, arrangedDrums, hasDrums } from '../src/bars.js'
import { drumEvents } from '../src/drums.js'

const s = {
  ...sample(),
  drums: { kit: 25, pattern: 'off' },
  barPatterns: {
    0: { chord: 'off', bass: 'walking' },
    1: { chord: 'strumPop', drums: 'shuffle' },
    2: { chord: 'arpWave', bass: 'off', drums: 'house' },
  },
}
test('Overrides are sparse, reversible, validated, and independent of phrase defaults', () => {
  assert.ok(validBars(s.barPatterns))
  for (const invalid of [
    [{}],
    { 2048: {} },
    { 2.5: {} },
    { 0: { notAPart: 'hold' } },
    { 1: { chord: 'walking' } },
    { 2: { bass: 'pop' } },
    { 3: { drums: 'unknown' } },
  ])
    assert.equal(validBars(invalid), false)
  const changed = {
    ...s,
    accompaniment: { chord: 'pulse', bass: 'octave' },
    drums: { kit: 16, pattern: 'pop' },
  }
  assert.deepEqual(barSettings(changed, 0), { chord: 'off', bass: 'walking', drums: 'pop' })
  assert.deepEqual(barSettings(changed, 1), { chord: 'strumPop', bass: 'octave', drums: 'shuffle' })
  assert.deepEqual(barSettings(changed, 3), barSettings(changed, null))
  const updated = { ...s, barPatterns: changeBar(s, 2, 'chord', '') }
  assert.deepEqual(updated.barPatterns[2], { bass: 'off', drums: 'house' })
  assert.deepEqual(changeBar(updated, 2, null), { 0: s.barPatterns[0], 1: s.barPatterns[1] })
  assert.equal(s.barPatterns[2].chord, 'arpWave')
  assert.deepEqual(transpose(s, 2, 1).barPatterns, s.barPatterns)
})
test('A long held chord is only split on a change in that part. Beats are absolute even with fractional chords', () => {
  const song = {
    ...s,
    notes: [],
    cs: [chord(0, '', 1.25), chord(0, '', 14.75)],
    barPatterns: { 1: { chord: 'arpDown' }, 2: { bass: 'off' }, 3: { drums: 'rock' } },
  }
  const chordPart = accompaniment(song, false, 1)
  assert.deepEqual(
    chordPart.filter((n) => n.p === 48 && n.d >= 1).map((n) => [n.t, n.d]),
    [
      [0, 1.25],
      [1.25, 2.75],
      [8, 8],
    ],
  )
  assert.deepEqual(
    chordPart.filter((n) => n.t >= 4 && n.t < 8).map((n) => n.t),
    [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5],
  )
  const bass = accompaniment(song, false, 2)
  assert.deepEqual(
    bass.map((n) => [n.t, n.d]),
    [
      [0, 1.25],
      [1.25, 6.75],
      [12, 4],
    ],
  )
  assert.deepEqual(
    accompaniment(song, false, 1, 5.1, 6.2),
    chordPart.filter((n) => n.t < 6.2 && n.t + n.d > 5.1),
  )
  const split = { ...song, cs: [chord(0, '', 5), chord(4, 'm', 3), chord(7, '7', 8)] }
  const second = accompaniment(split, false, 1, 4, 8)
  assert.equal(second[0].p, 55)
  assert.equal(second[2].p, 59)
  assert.deepEqual(arrangedDrums(song, 0, 16), arrangedDrums(split, 0, 16))
})
test('Only the chosen measures play drum hits, including when the default is off', () => {
  assert.ok(hasDrums(s))
  assert.deepEqual(arrangedDrums(s, 0, 32), [
    ...drumEvents('shuffle', 4, 8),
    ...drumEvents('house', 8, 12),
  ])
  assert.deepEqual(arrangedDrums(s, 5.4, 8.6), [
    ...drumEvents('shuffle', 5.4, 8),
    ...drumEvents('house', 8, 8.6),
  ])
  const off = {
    ...s,
    notes: [],
    cs: [chord(5)],
    barPatterns: { 0: { drums: 'off' } },
    drums: { kit: 0, pattern: 'pop' },
  }
  assert.equal(hasDrums(off), false)
  assert.equal(
    parseMidi(encode(off, true, 'separate', true)).tracks.some((t) => t.some((e) => e.channel === 9)),
    false,
  )
})
test('MIDI encodes the same changing rhythms and rests as playback, on three independent channels', () => {
  const original = events(s, true)
  const bytes = encode(s, true, 'separate', true)
  const { header, tracks } = parseMidi(bytes)
  for (const [track, channel] of [
    [1, 1],
    [2, 2],
    [3, 9],
  ]) {
    const actual = []
    let tick = 0
    for (const e of tracks.find((t) => t.some((e) => e.channel === channel))) {
      tick += e.deltaTime
      if (e.type === 'noteOn') actual.push([e.noteNumber, tick])
    }
    const expected = original
      .filter((n) => n.track === track)
      .map((n) => [n.p, Math.round(n.t * header.ticksPerBeat)])
    assert.deepEqual(actual.sort(), expected.sort())
  }
  const imported = decode(bytes)
  assert.ok(imported.tracks[1].notes.every((n) => n.t >= 4))
  assert.ok(imported.tracks[2].notes.every((n) => n.t < 8 || n.t >= 12))
  assert.deepEqual(imported.tracks[0], decode(encode(sample(), true, 'separate', true)).tracks[0])
})
