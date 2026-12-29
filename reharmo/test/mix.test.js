import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMidi } from 'midi-file'
import { sample, chord } from '../src/harmony.js'
import { mixAt, mixPatch, validMix, voicedNotes } from '../src/mix.js'
import { events, encode, decode } from '../src/audio.js'

const song = {
  ...sample(),
  notes: [{ t: 0, p: 65, d: 16, v: 0.9 }],
  cs: [chord(0, '', 16)],
  drums: { kit: 0, pattern: 'pop' },
  volumes: [0.8, 0.6, 0.7, 0.72],
  barMix: {
    1: {
      0: { program: 73, volume: 0.4 },
      1: { program: 25, volume: 0 },
      2: { program: 38, volume: 1 },
      3: { program: 25, volume: 0.15 },
    },
    2: {
      0: { program: 73, volume: 0.25 },
      1: { volume: 0.25 },
      2: { volume: 0.9 },
      3: { volume: 0.72 },
    },
  },
}
test('Mix defaults, independent overrides, zero values, reset and validation', () => {
  assert.ok(validMix(song))
  assert.deepEqual(mixAt(sample()), { ids: [0, 4, 33, 0], volumes: [0.8, 0.6, 0.6, 0.72] })
  assert.deepEqual(mixAt(song, 1), { ids: [73, 25, 38, 25], volumes: [0.4, 0, 1, 0.15] })
  const updated = { ...song, ...mixPatch(song, null, 1, 'program', 16) }
  assert.equal(mixAt(updated, 1).ids[1], 25)
  assert.equal(mixAt(updated, 2).ids[1], 16)
  const restored = { ...updated, ...mixPatch(updated, 1, 1, 'program', null) }
  assert.deepEqual(restored.barMix[1][1], { volume: 0 })
  assert.equal(mixAt(restored, 1).ids[1], 16)
  assert.equal(mixPatch(restored, 1, 1, 'volume', null).barMix[1][1], undefined)
  assert.deepEqual(song.barMix[1][1], { program: 25, volume: 0 })
  const kit = { ...song, ...mixPatch(song, null, 3, 'program', 40) }
  assert.equal(mixAt(kit, 1).ids[3], 25)
  assert.equal(mixAt(kit, 2).ids[3], 40)
  for (const bad of [
    { volumes: [1] },
    { volumes: [0, 1, 1, 1.1] },
    { barMix: { 2048: {} } },
    { barMix: { 0: { 4: { program: 0 } } } },
    { barMix: { 0: { 3: { program: 73 } } } },
    { barMix: { 1: { 0: { volume: -0.01 } } } },
    { barMix: { 0: { 0: { volume: '1' } } } },
  ])
    assert.equal(validMix(bad), false)
})
test('Held notes are divided only for actual program changes and not for volume', () => {
  const notes = voicedNotes(song, events(song, true))
  const changes = (track) => notes.filter((n) => n.track === track).map((n) => [n.t, n.d, n.program])
  assert.deepEqual(changes(0), [
    [0, 4, 0],
    [4, 8, 73],
    [12, 4, 0],
  ])
  assert.deepEqual(changes(2), [
    [0, 4, 33],
    [4, 4, 38],
    [8, 8, 33],
  ])
  assert.deepEqual(
    changes(1).filter((_, i) => i % 3 === 0),
    [
      [0, 4, 4],
      [4, 4, 25],
      [8, 8, 4],
    ],
  )
  for (const [t, , id] of changes(3)) assert.equal(id, t >= 4 && t < 8 ? 25 : 0)
})
test('MIDI sends programs and CC7 on the correct beats and channels, between release and new attack', () => {
  const bytes = encode(song, true, 'separate', true)
  const { header, tracks } = parseMidi(bytes)
  const bar = header.ticksPerBeat * 4
  for (const [part, channel] of [0, 1, 2, 9].entries()) {
    const track = tracks.find((t) => t.some((e) => e.channel === channel))
    let ticks = 0
    const changes = [],
      levels = [],
      boundary = []
    for (const e of track) {
      ticks += e.deltaTime
      if (e.type === 'programChange') changes.push([ticks / bar, e.programNumber])
      if (e.type === 'controller' && e.controllerType === 7) levels.push([ticks / bar, e.value])
      if (ticks === bar) boundary.push(e.type)
    }
    const expected = (key) =>
      Array.from({ length: 4 }, (_, i) => [i, mixAt(song, i)[key][part]]).filter(
        (e, i, list) => !i || list[i - 1][1] !== e[1],
      )
    assert.deepEqual(changes, expected('ids'))
    assert.deepEqual(
      levels,
      expected('volumes').map(([b, v]) => [b, Math.round(v * 127)]),
    )
    assert.ok(boundary.indexOf('noteOff') < boundary.indexOf('programChange'))
    assert.ok(boundary.indexOf('controller') < boundary.indexOf('noteOn'))
  }
  const decoded = decode(bytes)
  assert.deepEqual(decode(bytes.buffer), decoded)
  assert.deepEqual(
    decoded.tracks.map((t) => t.name),
    ['Melody', 'Chords', 'Bass'],
  )
  assert.deepEqual(
    decoded.tracks[0].notes.map((n) => [n.t, n.d]),
    [
      [0, 4],
      [4, 8],
      [12, 4],
    ],
  )
  const merged = parseMidi(encode(song, true, 'merge', false, false))
  assert.deepEqual(
    merged.tracks.flatMap((t) =>
      t.filter((e) => e.type === 'programChange').map((e) => [e.channel, e.programNumber]),
    ),
    [
      [1, 4],
      [1, 25],
      [1, 4],
    ],
  )
})
