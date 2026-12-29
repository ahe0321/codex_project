import test from 'node:test'
import assert from 'node:assert/strict'
import { Player } from '../src/audio.js'
import { sample } from '../src/harmony.js'
import { snapshotPair, restorePair, playlistOrder } from '../src/pairPresets.js'
import { pairedTakes, pairRotation } from '../src/pairedTakes.js'
import { snapshotBars } from '../src/barPresets.js'
import examples from '../src/barExamples.json' with { type: 'json' }
import { melodyStyles, melodyTake } from '../src/melodyPresets.js'
import { mixAt } from '../src/mix.js'

// Simulate irregular timer ticks. Web Audio attack times must still be
// exactly on the beat, including when a channel changes near a loop boundary.
function simulate(t) {
  const player = new Player()
  const ctx = { currentTime: 0 }
  const attacks = [],
    levels = [],
    cursor = []
  let tick
  t.mock.method(globalThis, 'setInterval', (fn) => {
    tick = fn
    return 0
  })
  player.setup = (s, bar) => {
    player.ctx = ctx
    player.volume = [...mixAt(s, bar).volumes, 0.45]
    player.gains = player.volume.map((_, i) => ({
      gain: {
        setValueAtTime(v, at) {
          levels.push({ track: i, v, at })
        },
        setTargetAtTime() {},
        cancelScheduledValues() {},
      },
    }))
    return ctx
  }
  // Keep Player.note and Player.release intact. A stop scheduled before the
  // attack cancels a Web Audio source, even if it was queued ahead of time.
  player.bank = {
    play(ctx, bus, program, n, at, duration) {
      const event = { ...n, at, duration, queued: ctx.currentTime }
      attacks.push(event)
      return [
        {
          stop(time) {
            event.stopped = time
          },
        },
      ]
    },
  }
  player.fade = () => {}
  player.bus = (i) => player.gains[i]
  const advance = (time) => {
    ctx.currentTime = time
    tick()
  }
  const play = (s, from, end, rotation) =>
    player.play(
      s,
      from,
      end,
      { smooth: true, loop: true, rotation },
      (p) => cursor.push(p),
      () => assert.fail('Loop terminated'),
    )
  return { play, player, advance, attacks, levels, cursor }
}

test('look-ahead schedules every first beat once and restores first-bar gain on the audio clock', (t) => {
  const { play, advance, attacks, levels, cursor } = simulate(t)
  const s = { ...sample(), bpm: 240, barMix: { 2: { 0: { volume: 0 } }, 3: { 0: { volume: 0.7 } } } }
  play(s, 8, 16)
  for (let ms = 23; ms <= 12300; ms += 23) advance(ms / 1000)
  const downbeats = attacks.filter((n) => n.track === 0 && n.t === 8)
  assert.equal(downbeats.length, 7)
  downbeats.forEach((n, i) => {
    assert.ok(Math.abs(n.at - (0.04 + 2 * i)) < 1e-8)
    assert.ok(n.queued < n.at)
  })
  const resets = levels.filter((n) => n.track === 0 && n.v === 0)
  assert.equal(resets.length, 6)
  resets.forEach((n, i) => assert.equal(n.at, downbeats[i + 1].at))
  assert.ok(cursor.every((p) => p >= 8 && p < 16))
})

test('switches preserve the clock, queued downbeat and subsequent passes of a short loop', (t) => {
  const { play, player, advance, attacks, cursor } = simulate(t)
  const s = { ...sample(), bpm: 240 }
  play(s, 4, 12)
  for (let i = 1; i < 100; i++) advance(i * 0.02)
  const changed = { ...s, barMix: { 2: { 0: { program: 73 } } } }
  player.changePattern(changed, 0, [2])
  for (let i = 100; i <= 215; i++) advance(i * 0.02)
  const melody = attacks.filter((n) => n.track === 0 && !(n.stopped <= n.at))
  assert.deepEqual(
    melody.filter((n) => n.t === 4).map((n) => n.at),
    [0.04, 2.04, 4.04],
  )
  assert.deepEqual(
    melody.filter((n) => n.t === 8).map((n) => n.program),
    [0, 73],
  )
  assert.ok(Math.abs(cursor.at(-1) - 5.04) < 1e-6)
})

test('very short partial bars use the exact requested duration and zero length is rejected', (t) => {
  const { play, advance, attacks } = simulate(t)
  const s = { ...sample(), bpm: 240 }
  assert.throws(() => play(s, 4, 4), RangeError)
  play(s, 4, 4.25)
  for (let i = 1; i <= 30; i++) advance(i * 0.02)
  const times = attacks.filter((n) => n.track === 0).map((n) => n.at)
  assert.ok(times.length > 10)
  times.forEach((at, i) => assert.ok(Math.abs(at - (0.04 + i * 0.0625)) < 1e-8))
})

test('an instrument change before the downbeat cancels the queued sample and replaces it on time', (t) => {
  const { play, player, advance, attacks } = simulate(t)
  const s = { ...sample(), bpm: 240 }
  play(s, 4, 8)
  for (let i = 1; i <= 49; i++) advance(i * 0.02)
  player.changePattern({ ...s, barMix: { 1: { 0: { program: 73 } } } }, 0, [1])
  for (let i = 50; i <= 56; i++) advance(i * 0.02)
  const next = attacks.filter((n) => n.track === 0 && n.at === 1.04)
  assert.equal(next.length, 2)
  assert.equal(next[0].program, 0)
  assert.ok(next[0].stopped < next[0].at)
  assert.equal(next[1].program, 73)
  assert.equal(next[1].stopped, undefined)
})

test('automatic rotation switches sound, gain and silent patterns at the same loop boundary', (t) => {
  const { play, advance, attacks, levels } = simulate(t)
  const variants = [73, 40, 65].map((program, i) => ({
    ...sample(),
    bpm: 240,
    barMix: { 1: { 0: { program, volume: [0.3, 0.9, 0.4][i] } } },
    drums: { kit: 0, pattern: i === 1 ? 'pop' : 'off' },
  }))
  const requests = []
  play(variants[0], 4, 8, (i) => {
    requests.push(i)
    return variants[i % 3]
  })
  for (let ms = 21; ms <= 6550; ms += 21) advance(ms / 1000)
  assert.deepEqual(requests, [1, 2, 3, 4, 5, 6])
  const notes = attacks.filter((n) => n.track === 0 && n.t === 4)
  assert.deepEqual(
    notes.map((n) => n.program),
    [73, 40, 65, 73, 40, 65, 73],
  )
  notes.forEach((n, i) => {
    assert.ok(Math.abs(n.at - (0.04 + i)) < 1e-8)
    assert.ok(n.queued < n.at)
  })
  const changes = levels.filter((n) => n.track === 0)
  assert.deepEqual(
    changes.map((n) => n.v),
    [0.9, 0.4, 0.3, 0.9, 0.4, 0.3],
  )
  assert.deepEqual(
    changes.map((n) => n.at),
    notes.slice(1).map((n) => n.at),
  )
  const drums = attacks.filter((n) => n.track === 3)
  assert.deepEqual([...new Set(drums.map((n) => Math.floor(n.at)))], [1, 4])
  assert.ok(drums.some((n) => n.at === 1.04 && n.queued < n.at))
})

test('melody comparisons rotate notes at the seam without changing accompaniment, drums or instrument', (t) => {
  const { play, advance, attacks } = simulate(t)
  const s = {
    ...sample(),
    bpm: 240,
    drums: { kit: 0, pattern: 'pop' },
    barMix: { 2: { 0: { program: 73 } } },
  }
  const choices = [2, 0, 3].map((i) => melodyTake(s, melodyStyles[i], 2, 2))
  const takeAt = (i) => choices[i % choices.length]
  play(takeAt(0).project, 8, 12, (i) => takeAt(i).project)
  for (let ms = 17; ms < 4350; ms += 17) advance(ms / 1000)
  let backing
  for (let i = 0; i < 4; i++) {
    const from = 0.04 + i
    const played = attacks.filter((n) => n.at >= from - 1e-8 && n.at < from + 1 - 1e-8)
    const melody = played.filter((n) => n.track === 0)
    const { generated } = takeAt(i)
    assert.equal(melody.length, generated.length)
    for (const [j, n] of melody.entries()) {
      const expected = generated[j]
      assert.equal(n.p, expected.p)
      assert.equal(n.program, 73)
      assert.ok(Math.abs(n.at - from - (expected.t - 8) / 4) < 1e-8)
      assert.ok(Math.abs(n.duration - expected.d / 4) < 1e-8)
      assert.ok(n.queued < n.at)
    }
    const other = played.filter((n) => n.track > 0).map((n) => [n.track, n.p, n.t, n.program])
    assert.deepEqual([...new Set(other.map((n) => n[0]))].sort(), [1, 2, 3])
    backing ??= other
    assert.deepEqual(other, backing)
  }
})

test('paired rotation queues each melody with the matching instrument, mix and rhythm on the first beat', (t) => {
  const { play, advance, attacks, levels } = simulate(t)
  const song = { ...sample(), bpm: 240 }
  const original = structuredClone(song)
  const [pop, swing] = examples.presets
  const pairs = [
    { style: melodyStyles[2], preset: pop },
    { style: melodyStyles[3], preset: swing },
    { style: melodyStyles[2], preset: swing },
  ]
  const takes = pairedTakes(song, pairs, 2, 2)
  play(takes[0].project, 8, 12, (i) => takes[i % takes.length].project)
  for (let ms = 17; ms < 4250; ms += 17) advance(ms / 1000)
  for (let i = 0; i < 4; i++) {
    const start = 0.04 + i
    const played = attacks.filter((n) => n.at >= start - 1e-8 && n.at < start + 1 - 1e-8)
    const { generated, project } = takes[i % 3]
    const { programs } = pairs[i % 3].preset.bars[0]
    const melody = played.filter((n) => n.track === 0)
    assert.deepEqual(
      melody.map((n) => n.p),
      generated.map((n) => n.p),
    )
    assert.equal(melody[0].at, start)
    assert.ok(melody[0].queued < start)
    for (const track of [0, 1, 2, 3]) {
      assert.deepEqual(
        [...new Set(played.filter((n) => n.track === track).map((n) => n.program))],
        [programs[track]],
      )
    }
    assert.deepEqual(snapshotBars(project, [2]), pairs[i % 3].preset.bars.slice(0, 1))
    assert.deepEqual(project.cs, original.cs)
  }
  assert.deepEqual(
    levels.filter((n) => n.track === 0).map((n) => [n.at, n.v]),
    [
      [1.04, 0.77],
      [3.04, 0.85],
      [4.04, 0.77],
    ],
  )
  assert.deepEqual(song, original)
})

test('paired settings repeat on target bars only and preserve existing music between them', () => {
  const s = { ...sample(), barMix: { 2: { 1: { volume: 0.12 } } }, barPatterns: { 2: { drums: 'pop' } } }
  const [pop, swing] = examples.presets
  const pairs = [pop, swing].map((preset) => ({ style: melodyStyles[3], preset }))
  const [a, b] = pairedTakes(s, pairs, 1, 4, [1, 3, 4])
  assert.deepEqual(snapshotBars(a.project, [1, 3, 4]), [...pop.bars, pop.bars[0]])
  assert.deepEqual(snapshotBars(b.project, [1, 3, 4]), Array(3).fill(swing.bars[0]))
  for (const take of [a, b]) {
    const untouched = [0, 2, 5, 6, 7]
    const outside = (n) => untouched.includes(Math.floor(n.t / 4))
    assert.deepEqual(snapshotBars(take.project, untouched), snapshotBars(s, untouched))
    assert.deepEqual(take.project.notes.filter(outside), s.notes.filter(outside))
    assert.deepEqual([take.from, take.end], [4, 20])
  }
})

test('saved combinations follow selection order across cache eviction and multiple wraps', (t) => {
  const { play, advance, attacks } = simulate(t)
  const song = { ...sample(), bpm: 240 }
  const original = structuredClone(song)
  const saved = examples.presets.map((preset, i) =>
    snapshotPair('조합 ' + i, { style: melodyStyles[i], preset }),
  )
  const order = [2, 0, 1].map((i) => restorePair(saved[i]))
  const takeAt = pairRotation(song, order, 2, 2)
  play(takeAt(0).project, 8, 12, (i) => takeAt(i).project)
  for (let ms = 17; ms < 6300; ms += 17) advance(ms / 1000)
  const downbeats = attacks.filter((n) => n.track === 0 && n.t === 8)
  assert.equal(downbeats.length, 7)
  downbeats.forEach((n, i) => {
    const pair = order[i % order.length]
    assert.ok(Math.abs(n.at - (0.04 + i)) < 1e-8)
    assert.ok(n.queued < n.at)
    assert.equal(n.program, pair.preset.bars[0].programs[0])
    assert.deepEqual(takeAt(i).generated, melodyTake(song, pair.style, 2, 2).generated)
  })
  assert.deepEqual(song, original)
})

test('playlist transitions keep distinct snapshots for repeated names on a continuous audio clock', (t) => {
  const { play, advance, attacks } = simulate(t)
  const song = { ...sample(), bpm: 240 }
  const original = structuredClone(song)
  const [pop, swing, ballad] = examples.presets
  const a = snapshotPair('후렴', { style: melodyStyles[1], preset: pop })
  const b = snapshotPair('엔딩', { style: melodyStyles[3], preset: swing })
  const c = snapshotPair('엔딩', { style: melodyStyles[0], preset: ballad })
  const lists = [
    { name: '둘', pairs: [a, b] },
    { name: '셋', pairs: [c, a, { ...b, name: '브리지' }] },
  ]
  const saved = structuredClone(lists)
  const order = playlistOrder(lists)
  assert.deepEqual(
    order.map(({ playlist: p }) => [p.name, p.number, p.total, p.position, p.length]),
    [
      ['둘', 1, 2, 1, 2],
      ['둘', 1, 2, 2, 2],
      ['셋', 2, 2, 1, 3],
      ['셋', 2, 2, 2, 3],
      ['셋', 2, 2, 3, 3],
    ],
  )
  const at = pairRotation(song, order, 2, 2)
  play(at(0).project, 8, 12, (i) => at(i).project)
  for (let ms = 19; ms < 10300; ms += 19) advance(ms / 1000)
  const downbeats = attacks.filter((n) => n.track === 0 && n.t === 8)
  assert.equal(downbeats.length, 11)
  const expected = [a, b, c, a, b]
  downbeats.forEach((n, i) => {
    const entry = expected[i % expected.length]
    assert.ok(Math.abs(n.at - (0.04 + i)) < 1e-8 && n.queued < n.at)
    assert.equal(n.program, entry.preset.bars[0].programs[0])
    assert.deepEqual(snapshotBars(at(i).project, [2]), entry.preset.bars.slice(0, 1))
    assert.deepEqual(at(i).generated, melodyTake(song, restorePair(entry).style, 2, 2).generated)
  })
  assert.deepEqual(song, original)
  assert.deepEqual(lists, saved)
})
