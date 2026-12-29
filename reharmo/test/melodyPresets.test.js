import test from 'node:test'
import assert from 'node:assert/strict'
import { sample, chord, timed, tones, pc, lengthOf } from '../src/harmony.js'
import { melodyStyles, melodyTake } from '../src/melodyPresets.js'

test('six distinct styles use only tones of the active chord, including split and partial bars', () => {
  const cs = Object.keys(tones).map((q, i) => chord(i, q, [1.25, 2, 5.25][i % 3], i + 4))
  const song = { ...sample(), cs, notes: [] }
  const chords = timed(cs)
  const rhythms = new Set()
  for (const style of melodyStyles) {
    const { generated, project, end } = melodyTake(song, style, 0, 100)
    assert.equal(end, lengthOf(cs))
    assert.equal(project.cs, cs)
    assert.deepEqual(project.notes, generated)
    rhythms.add(JSON.stringify(generated.map((n) => n.t)))
    for (const c of chords) {
      const hits = generated.filter((n) => n.t >= c.t && n.t < c.t + c.d)
      assert.equal(hits[0].t, c.t)
      for (const [i, n] of hits.entries()) {
        assert.ok(n.p >= 60 && n.p <= 84)
        assert.ok(tones[c.q].some((v) => pc(v + c.r) === pc(n.p)))
        assert.ok(n.d > 0 && n.t + n.d <= (hits[i + 1]?.t ?? c.t + c.d) + 1e-8)
      }
    }
  }
  assert.equal(rhythms.size, 6)
  assert.deepEqual(song.notes, [])
})

test('only the requested bars change and sustained notes retain both tails', () => {
  const held = { t: 1, d: 20, p: 58, v: 0.7 }
  const gap = { t: 9, d: 1, p: 55, v: 0.8 }
  const song = { ...sample(), notes: [held, gap] }
  const initial = structuredClone(song)
  const take = melodyTake(song, melodyStyles[2], 1, 3)
  assert.equal(take.replaced, 2)
  assert.equal(take.generated.length, 24)
  assert.deepEqual(
    take.project.notes.filter((n) => n.p < 60),
    [
      { ...held, d: 3 },
      { ...held, t: 16, d: 5 },
    ],
  )
  const sparse = melodyTake(song, melodyStyles[2], 1, 3, [1, 3])
  assert.equal(sparse.replaced, 1)
  assert.equal(sparse.generated.length, 16)
  assert.ok(sparse.generated.every((n) => n.t >= 4 && (n.t < 8 || n.t >= 12) && n.t < 16))
  assert.deepEqual(
    sparse.project.notes.filter((n) => n.p < 60),
    [{ ...held, d: 3 }, { ...held, t: 8, d: 4 }, gap, { ...held, t: 16, d: 5 }],
  )
  assert.deepEqual(song, initial)
  assert.equal(melodyTake(song, melodyStyles[0], 9, 10), null)
})
