import test from 'node:test'
import assert from 'node:assert/strict'
import { sample, chord, timed, bassNote, voicings } from '../src/harmony.js'
import { events, encode, decode } from '../src/audio.js'
import { accompaniment, chordPatterns, bassPatterns, validPatterns } from '../src/accompaniment.js'

const project = (chord, bass) => ({ ...sample(), accompaniment: { chord, bass } })
const part = (s, track) => events(s, true).filter((n) => n.track === track)

test('Older phrases keep sustained parts. All chord and bass combinations are independent', () => {
  const original = sample()
  const cs = timed(original.cs)
  assert.deepEqual(events(original, true), events(project('hold', 'hold'), true))
  assert.deepEqual(
    part(original, 1),
    cs.flatMap((c, i) => voicings(cs)[i].map((p) => ({ p, t: c.t, d: c.d, v: 0.58, track: 1 }))),
  )
  assert.deepEqual(
    part(original, 2),
    cs.map((c) => ({ p: bassNote(c), t: c.t, d: c.d, v: 0.74, track: 2 })),
  )
  assert.equal(validPatterns({ chord: 'walking', bass: 'strumPop' }), false)
  for (const [chord] of chordPatterns) {
    for (const [bass] of bassPatterns) {
      const s = project(chord, bass)
      assert.ok(validPatterns(s.accompaniment))
      assert.deepEqual(part(s, 0), part(original, 0))
      assert.deepEqual(part(s, 1), part(project(chord, 'hold'), 1))
      assert.deepEqual(part(s, 2), part(project('hold', bass), 2))
    }
  }
})
test('Patterns respect chord boundaries, slash bass and fractional splits at all tempos', () => {
  const cs = [
    chord(0, 'M9', 0.125, 4),
    chord(6, 'dim', 0.5),
    chord(4, 'aug', 1.25),
    chord(3, '7', 9.875),
  ]
  for (const bpm of [20, 137, 320]) {
    for (const [track, options] of [
      [1, chordPatterns],
      [2, bassPatterns],
    ]) {
      const unique = new Set()
      for (const [id] of options) {
        const s = { ...project(track === 1 ? id : 'hold', track === 2 ? id : 'hold'), cs, bpm }
        const notes = accompaniment(s, true, track)
        unique.add(JSON.stringify(notes))
        for (const c of timed(cs)) {
          const group = notes.filter((n) => n.t >= c.t && n.t < c.t + c.d)
          assert.equal(group[0].t, c.t)
          if (track === 2) assert.equal(group[0].p, bassNote(c))
          assert.ok(
            group.every(
              (n) =>
                n.d > 0 && n.t + n.d <= c.t + c.d + 1e-8 && Number.isInteger(n.p) && n.v > 0 && n.v <= 1,
            ),
          )
        }
      }
      assert.equal(unique.size, options.length)
    }
  }
})
test('Arpeggios, alternating strokes and walking bass have the intended timing and direction', () => {
  const s = { ...project('strumBoth', 'walking'), cs: [chord(0), chord(7, '7', 4, 11)] }
  const stroke = part(s, 1).slice(0, 6)
  assert.deepEqual(
    stroke.map((n) => n.p),
    [48, 52, 55, 55, 52, 48],
  )
  assert.ok(stroke.every((n, i) => !i || n.t > stroke[i - 1].t))
  assert.equal(stroke[3].t, 0.5)
  const bass = part(s, 2)
  assert.equal(Math.abs(bass[3].p - bass[4].p), 1)
  assert.equal(bass[4].p, 47)
  s.accompaniment.chord = 'arpWave'
  assert.deepEqual(
    part(s, 1)
      .slice(0, 5)
      .map((n) => [n.t, n.p]),
    [
      [0, 48],
      [0.5, 52],
      [1, 55],
      [1.5, 52],
      [2, 48],
    ],
  )
})
test('MIDI stores the performed rhythm, pitches, note lengths and accents for every pattern', () => {
  for (const [i, [id]] of chordPatterns.entries()) {
    const s = { ...project(id, bassPatterns[i][0]), bpm: 137 }
    const { tracks } = decode(encode(s, true, 'separate', true))
    for (const track of [1, 2]) {
      const sort = (a, b) => a.t - b.t || a.p - b.p
      const expected = part(s, track).sort(sort)
      const actual = tracks[track].notes.sort(sort)
      assert.equal(actual.length, expected.length)
      actual.forEach((n, j) => {
        const e = expected[j]
        assert.equal(n.p, e.p)
        assert.ok(
          Math.abs(n.t - e.t) < 0.0011 && Math.abs(n.d - e.d) < 0.0021 && Math.abs(n.v - e.v) < 0.008,
        )
      })
    }
  }
})
test('Merged MIDI retriggers unisons without early note-offs or doubled attacks', () => {
  for (const chord of ['hold', 'arpUp', 'strumPop', 'pulse']) {
    for (const bass of ['octave', 'walking', 'arpWave']) {
      const s = project(chord, bass)
      const expected = new Set(
        events(s, true)
          .filter((n) => n.track !== 0)
          .map((n) => [n.p, Math.round(n.t * 480)].join('/')),
      )
      const merged = decode(encode(s, true, 'merge', false)).tracks[0].notes
      const ends = new Map()
      for (const n of merged) {
        assert.ok(expected.delete([n.p, Math.round(n.t * 480)].join('/')))
        assert.ok((ends.get(n.p) ?? 0) <= n.t + 1e-6)
        ends.set(n.p, n.t + n.d)
      }
      assert.equal(expected.size, 0)
    }
  }
})
