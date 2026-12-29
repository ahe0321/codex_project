import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseMidi } from 'midi-file'
import { sample, chord } from '../src/harmony.js'
import { encode, decode, events } from '../src/audio.js'
import {
  DRUM,
  CLICK,
  kits,
  grooves,
  drumsOf,
  drumProgram,
  drumEvents,
  validDrums,
} from '../src/drums.js'
import { SoundBank } from '../src/soundfont.js'

const s = sample()
const withKit = (pattern, kit = 0) => ({ ...s, drums: { pattern, kit } })
test('Old phrases are quiet, invalid kits and grooves are rejected and metronome stays independent', () => {
  assert.deepEqual(drumsOf(s), { kit: 0, pattern: 'off' })
  assert.equal(validDrums({ kit: 128, pattern: 'pop' }), false)
  assert.equal(validDrums({ kit: 0, pattern: 'invalid' }), false)
  assert.deepEqual(events(s, true, true), events(withKit('off'), true, true))
  const on = events(withKit('swing'), true, true)
  assert.deepEqual(
    on.filter((n) => n.track !== DRUM),
    events(s, true, true),
  )
  assert.equal(on.filter((n) => n.track === CLICK).length, 32)
  assert.deepEqual(
    encode(s, true, 'separate', true),
    encode(withKit('pop'), true, 'separate', true, false),
  )
})
test('Every rhythm is unique, fills one bar, has playable samples in every kit and stays in time over splits', () => {
  const file = readFileSync(new URL('../src/bank/TimGM6mb.sf2', import.meta.url))
  const bank = new SoundBank(file.buffer.slice(file.byteOffset, file.byteOffset + file.length))
  const seen = new Set()
  const mock = { createBuffer: (_, size) => ({ getChannelData: () => new Float32Array(size) }) }
  for (const [id, { hits, steps }] of grooves) {
    if (id === 'off') continue
    seen.add(JSON.stringify(hits))
    assert.ok(hits.length > 5)
    assert.ok([12, 16].includes(steps))
    assert.deepEqual(drumEvents(id, 0, 4), hits)
    assert.deepEqual(
      drumEvents(id, 1.75, 9.3),
      drumEvents(id, 0, 9.3).filter((n) => n.t >= 1.75),
    )
    for (const hit of hits) {
      assert.ok(hit.t >= 0 && hit.d > 0 && hit.t + hit.d <= 4 && hit.v > 0 && hit.v <= 1)
      for (const kit of kits.keys()) {
        const zones = bank.regions(drumProgram(kit), hit.p)
        assert.ok(
          zones.some((z) => z.low <= hit.p && z.high >= hit.p && bank.sample(mock, z.g[53]).rms > 0),
        )
      }
    }
    const project = {
      ...withKit(id),
      notes: [],
      cs: [chord(4, '', 0.375), chord(0, 'm', 2), chord(5, '7', 6)],
    }
    const drums = events(project, true).filter((n) => n.track === DRUM)
    assert.deepEqual(drums, drumEvents(id, 0, 8.375))
    assert.ok(drums.every((n) => n.t + n.d <= 8.375))
  }
  assert.equal(seen.size, 16)
  assert.ok(drumEvents('shuffle', 0, 4).some((n) => n.t === 2 / 3))
})
test('GM channel 10 preserves kit, hit timing and accents and is excluded on melody import', () => {
  for (const pattern of grooves.keys())
    for (const kit of kits.keys()) {
      const project = withKit(pattern, kit)
      const bytes = encode(project, true, 'separate', true)
      const { header, tracks } = parseMidi(bytes)
      const part = tracks.find((t) => t.some((e) => e.channel === 9))
      if (pattern === 'off') {
        assert.equal(part, undefined)
        continue
      }
      assert.equal(part.find((e) => e.type === 'programChange').programNumber, kit)
      let tick = 0
      const actual = []
      for (const e of part) {
        tick += e.deltaTime
        if (e.type === 'noteOn') actual.push([tick, e.noteNumber, e.velocity])
      }
      const expected = drumEvents(pattern, 0, 32).map((n) => [
        Math.round(n.t * header.ticksPerBeat),
        n.p,
        Math.floor(n.v * 127),
      ])
      assert.deepEqual(actual.sort(), expected.sort())
    }
  const imported = decode(encode(withKit('pop'), true, 'merge', true))
  assert.deepEqual(
    imported.tracks.map((t) => t.name),
    ['Melody', 'Chords'],
  )
})
