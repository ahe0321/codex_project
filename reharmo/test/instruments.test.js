import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseMidi } from 'midi-file'
import { sample } from '../src/harmony.js'
import { encode } from '../src/audio.js'
import { SoundBank } from '../src/soundfont.js'
import { programs, instrumentsOf, defaults, isSelection } from '../src/instruments.js'

test('The sound bank has nonempty regions at every pitch for all selectable instruments', () => {
  const file = readFileSync(new URL('../src/bank/TimGM6mb.sf2', import.meta.url))
  const bank = new SoundBank(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  assert.equal(programs.size, 27)
  const mockContext = { createBuffer: (_, size) => ({ getChannelData: () => new Float32Array(size) }) }
  for (const [id, name] of programs) {
    for (let p = 0; p < 128; p++) {
      const regions = bank.regions(id, p)
      assert.ok(regions.length > 0, name)
      for (const { g } of regions) {
        const sample = bank.sample(mockContext, g[53])
        assert.ok(sample.rate > 0 && sample.rms > 0 && sample.loopStart >= 0, name)
      }
    }
  }
})
test('Legacy saves resolve to the default trio, unknown values are rejected', () => {
  assert.deepEqual(instrumentsOf(sample()), [0, 4, 33])
  for (const value of [[0, 4], [0, null, 33], [60, 4, 33], ['0', 4, 33], {}, undefined]) {
    assert.equal(isSelection(value), false)
    assert.deepEqual(instrumentsOf({ instruments: value }), defaults)
  }
})
test('MIDI program changes follow selected voices and the requested track layout', () => {
  const s = { ...sample(), instruments: [73, 24, 38] }
  const midiPrograms = (bass, melody) =>
    parseMidi(encode(s, true, bass, melody)).tracks.flatMap((t) =>
      t.filter((e) => e.type === 'programChange').map((e) => [e.channel, e.programNumber]),
    )
  assert.deepEqual(midiPrograms('separate', true), [
    [0, 73],
    [1, 24],
    [2, 38],
  ])
  assert.deepEqual(midiPrograms('separate', false), [
    [1, 24],
    [2, 38],
  ])
  assert.deepEqual(midiPrograms('none', true), [
    [0, 73],
    [1, 24],
  ])
  assert.deepEqual(midiPrograms('merge', false), [[1, 24]])
})
