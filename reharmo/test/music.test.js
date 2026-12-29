import test from 'node:test'
import assert from 'node:assert/strict'
import {
  sample,
  analyze,
  candidates,
  patterns,
  repeat,
  title,
  timed,
  transpose,
  variations,
  modulations,
  lengthOf,
  voicings,
  tones,
  pc,
  fit,
  shift,
} from '../src/harmony.js'
import { encode, decode, events } from '../src/audio.js'
import { parseMidi } from 'midi-file'
const s = sample()
test('Template analysis and split segment scores', () => {
  assert.equal(patterns.length, 15)
  assert.equal(lengthOf(s.cs), 32)
  assert.equal(analyze(s.notes, s.cs).score, 98)
  const c = timed(s.cs)[2],
    before = candidates(s, c),
    after = candidates(s, { ...c, t: 10, d: 2 })
  assert.notDeepEqual(before, after)
  assert.equal(fit({ d: 1, p: 61 }, { r: 0, q: '' }), 'clash')
  assert.equal(fit({ d: 0.25, p: 61 }, { r: 0, q: '' }), 'brief')
  assert.equal(
    analyze(
      [{ p: 60, t: 0, d: 4 }],
      [
        { r: 0, q: '', d: 2 },
        { r: 11, q: '', d: 2 },
      ],
    ).hits,
    1,
  )
  for (const pattern of patterns) {
    const cs = repeat(pattern.cs, 27.5)
    assert.equal(lengthOf(cs), 27.5)
    assert.ok(cs.every((c) => !title(c).includes('undefined') && tones[c.q]))
    voicings(cs).forEach((v, j) =>
      assert.deepEqual(v.map((p) => pc(p - cs[j].r)).sort(), tones[cs[j].q].map(pc).sort()),
    )
  }
})
test('Transforms preserve duration, shift only the requested segment and keep the original intact', () => {
  for (let j = 0; j < 8; j++) {
    for (const a of [...variations(s, j), ...modulations(s, j, 2, true)].filter((a) => a.on)) {
      assert.equal(lengthOf(a.project.cs), 32)
      assert.ok(a.project.cs.every((c) => tones[c.q]))
    }
  }
  const newSong = transpose(s, 2, 3)
  assert.equal(newSong.cs[2].r, 4)
  assert.equal(newSong.cs[3].r, 11)
  assert.deepEqual(
    newSong.notes.map((a) => a.p),
    s.notes.map((a) => a.p + (a.t < 12 ? 0 : 2)),
  )
  assert.deepEqual(s, sample())
})
test('All 24 key signatures, tempo, volumes and track layout survive MIDI serialization', () => {
  for (let key = 0; key < 12; key++)
    for (const minor of [true, false]) {
      const m = { ...s, key, minor, bpm: 139, cs: s.cs.map((c) => shift(c, key)) }
      const out = decode(encode(m, true, 'separate', true))
      assert.deepEqual([out.key, out.minor, out.bpm], [key, minor, m.bpm])
      assert.deepEqual(
        out.tracks.map((t) => t.name),
        ['Melody', 'Chords', 'Bass'],
      )
      out.tracks[0].notes.forEach((n, i) => {
        const original = s.notes[i]
        assert.equal(n.p, original.p)
        assert.ok(
          Math.abs(n.t - original.t) < 0.003 &&
            Math.abs(n.d - original.d) < 0.003 &&
            Math.abs(n.v - original.v) < 0.01,
        )
      })
    }
  const mod = transpose(s, 2, 3)
  const keys = parseMidi(encode(mod, true, 'separate', true)).tracks[0].filter(
    (e) => e.type === 'keySignature',
  )
  assert.deepEqual(
    keys.map((a) => [a.deltaTime, a.key]),
    [
      [0, 0],
      [5760, 2],
    ],
  )
  for (const smooth of [true, false]) {
    const merged = decode(encode(s, smooth, 'merge', false))
    assert.equal(merged.tracks.length, 1)
    assert.equal(merged.tracks[0].notes.length, events(s, smooth).filter((a) => a.track > 0).length)
    assert.equal(
      decode(encode(s, smooth, 'none', false)).tracks[0].notes.length,
      merged.tracks[0].notes.length - 8,
    )
  }
})
