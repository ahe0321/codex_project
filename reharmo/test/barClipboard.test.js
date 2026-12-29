import test from 'node:test'
import assert from 'node:assert/strict'
import { sample } from '../src/harmony.js'
import { captureBar, captureBars, pastePlan, replaceBarSettings } from '../src/barClipboard.js'
import { barSettings, validBars } from '../src/bars.js'
import { mixAt, validMix } from '../src/mix.js'
import { events } from '../src/audio.js'

function fixture() {
  return {
    ...sample(),
    drums: { kit: 16, pattern: 'pop' },
    barPatterns: {
      0: { chord: 'arpWave', bass: 'octave', drums: 'sixteen' },
      1: { chord: 'off', bass: 'off', drums: 'off' },
    },
    barMix: {
      0: {
        0: { program: 73, volume: 0.85 },
        1: { program: 0, volume: 0 },
        2: { program: 34, volume: 1 },
        3: { program: 0, volume: 0.5 },
      },
      1: { 0: { volume: 0 }, 3: { program: 25 } },
    },
  }
}
test('A paste copies all four tracks and three patterns without moving any notes or chords', () => {
  const s = fixture()
  const original = structuredClone(s)
  const clip = captureBar(s, 0)
  const patch = replaceBarSettings(s, 1, clip)
  assert.deepEqual(Object.keys(patch).sort(), ['barMix', 'barPatterns'])
  const result = { ...s, ...patch }
  assert.ok(validMix(result) && validBars(result.barPatterns))
  assert.deepEqual(s, original)
  assert.deepEqual(result.barMix[1], s.barMix[0])
  assert.deepEqual(result.barPatterns[1], s.barPatterns[0])
  assert.equal(replaceBarSettings(result, 1, clip), null)
  assert.equal(replaceBarSettings(s, 0, clip), null)
  const bass = events(result, true).filter((n) => n.track === 2)
  assert.notEqual(bass.find((n) => n.t === 0).p, bass.find((n) => n.t === 4).p)
  s.barMix[0][1].volume = 0.9
  s.barPatterns[0].bass = 'off'
  const again = replaceBarSettings(result, 2, clip)
  assert.deepEqual(again.barMix[2], original.barMix[0])
  assert.deepEqual(again.barPatterns[2], original.barPatterns[0])
  assert.notEqual(again.barMix[2][1], result.barMix[1][1])
  assert.deepEqual(result.barMix[1], original.barMix[0])
  assert.deepEqual(result.barPatterns[1], original.barPatterns[0])
})
test('Partial and default bars clear stale overrides and preserve rests and silence', () => {
  const s = fixture()
  const result = { ...s, ...replaceBarSettings(s, 0, captureBar(s, 1)) }
  assert.deepEqual(result.barMix[0], s.barMix[1])
  assert.deepEqual(result.barPatterns[0], s.barPatterns[1])
  assert.ok(!events(result, true).some((n) => n.track > 0 && n.t < 8))
  const cleared = replaceBarSettings(s, 0, captureBar(s, 2))
  assert.deepEqual(cleared, replaceBarSettings(s, 0))
  assert.deepEqual(cleared, { barMix: { 1: s.barMix[1] }, barPatterns: { 1: s.barPatterns[1] } })
  assert.equal(replaceBarSettings(s, 2), null)
})
test('Inherited settings keep their captured sound if defaults change before paste', () => {
  const s = fixture()
  const clip = captureBar(s, 2)
  const changed = {
    ...s,
    instruments: [73, 4, 33],
    volumes: [0.8, 0.6, 0, 0.72],
    drums: { kit: 0, pattern: 'off' },
  }
  const result = { ...changed, ...replaceBarSettings(changed, 1, clip) }
  assert.deepEqual(mixAt(result, 1), mixAt(s, 2))
  assert.deepEqual(barSettings(result, 1), barSettings(s, 2))
  assert.deepEqual(result.barMix[1], { 0: { program: 0 }, 2: { volume: 0.6 }, 3: { program: 16 } })
  assert.deepEqual(result.barPatterns[1], { drums: 'pop' })
})

test('Multi-paste updates only the chosen rows with independent copies, including silent parts', () => {
  const s = fixture()
  const clip = captureBar(s, 0)
  const targets = new Set([1, 3, 4, 6])
  const patch = replaceBarSettings(s, targets, clip)
  const updated = { ...s, ...patch }
  assert.ok(validMix(updated) && validBars(updated.barPatterns))
  for (const i of targets) {
    assert.deepEqual(updated.barMix[i], s.barMix[0])
    assert.deepEqual(updated.barPatterns[i], s.barPatterns[0])
  }
  for (const i of [0, 2, 5, 7]) {
    assert.equal(updated.barMix[i], s.barMix[i])
    assert.equal(updated.barPatterns[i], s.barPatterns[i])
  }
  assert.equal(replaceBarSettings(updated, targets, clip), null)
  assert.equal(replaceBarSettings(s, [], clip), null)
  assert.deepEqual(replaceBarSettings(updated, targets, captureBar(s, 2)), {
    barPatterns: { 0: s.barPatterns[0] },
    barMix: { 0: s.barMix[0] },
  })
  updated.barMix[3][1].volume = 0.99
  updated.barPatterns[3].bass = 'walking'
  assert.equal(updated.barMix[4][1].volume, 0)
  assert.equal(updated.barPatterns[4].bass, 'octave')
  assert.deepEqual(s, fixture())
})
test('All bars up to the phrase limit can be pasted in one patch', () => {
  const s = fixture()
  const targets = Array.from({ length: 2048 }, (_, i) => i)
  const patch = replaceBarSettings(s, targets, captureBar(s, 1))
  assert.ok(validMix(patch) && validBars(patch.barPatterns))
  assert.equal(Object.keys(patch.barMix).length, targets.length)
  assert.equal(Object.keys(patch.barPatterns).length, targets.length)
  assert.deepEqual(patch.barPatterns[2047], s.barPatterns[1])
  assert.deepEqual(patch.barMix[2047], s.barMix[1])
  assert.equal(patch.barMix[1], s.barMix[1])
})

test('Sequence order is chronological and an overlapping paste reads an immutable snapshot', () => {
  const s = fixture()
  const clip = captureBars(s, new Set([2, 1, 0]))
  assert.deepEqual(
    clip.map((x) => x.source),
    [0, 1, 2],
  )
  const { targets } = pastePlan(clip, [1], 8)
  assert.deepEqual(targets, [1, 2, 3])
  const original = structuredClone(s)
  s.barMix[0][1].volume = 0.81
  s.barPatterns[1].bass = 'walking'
  s.barMix[3] = { 0: { program: 73 } }
  s.barPatterns[3] = { drums: 'shuffle' }
  const after = { ...s, ...replaceBarSettings(s, targets, clip) }
  assert.deepEqual(after.barMix[1], original.barMix[0])
  assert.deepEqual(after.barMix[2], original.barMix[1])
  assert.deepEqual(after.barPatterns[1], original.barPatterns[0])
  assert.deepEqual(after.barPatterns[2], original.barPatterns[1])
  assert.equal(after.barMix[3], undefined)
  assert.equal(after.barPatterns[3], undefined)
  assert.equal(after.cs, s.cs)
  assert.equal(after.notes, s.notes)
  assert.equal(replaceBarSettings(after, targets, clip), null)
  assert.ok(validMix(after) && validBars(after.barPatterns))
})
test('One-pass sequences never truncate or overflow, including at the last bar', () => {
  const s = fixture()
  const clip = captureBars(s, [4, 0, 1])
  assert.deepEqual(
    clip.map((x) => x.source),
    [0, 1, 4],
  )
  assert.deepEqual(pastePlan(clip, [5], 8).targets, [5, 6, 7])
  assert.deepEqual(pastePlan(clip, [7, 3, 5], 8).targets, [3, 5, 7])
  assert.deepEqual(pastePlan(clip, [], 8).targets, [])
  for (const [bars, count] of [
    [[6], 8],
    [[0], 2],
    [[0, 3], 8],
    [[0, 1, 8], 8],
  ]) {
    const plan = pastePlan(clip, bars, count)
    assert.ok(plan.error)
    assert.deepEqual(plan.targets, [])
    assert.equal(replaceBarSettings(s, plan.targets, clip), null)
  }
  const single = captureBars(s, [1])
  assert.deepEqual(pastePlan(single, [2, 3, 7], 8).targets, [2, 3, 7])
})
test('Each bar independently preserves the captured sound across changed phrase defaults', () => {
  const s = fixture()
  const clip = captureBars(s, [0, 1, 2])
  const changed = {
    ...s,
    instruments: [73, 0, 34],
    volumes: [0, 0.9, 0.33, 1],
    drums: { kit: 25, pattern: 'off' },
  }
  const { targets } = pastePlan(clip, [7, 4, 6], 8)
  const final = { ...changed, ...replaceBarSettings(changed, targets, clip) }
  for (const [i, target] of targets.entries()) {
    assert.deepEqual(barSettings(final, target), barSettings(s, i))
    assert.deepEqual(mixAt(final, target), mixAt(s, i))
  }
  assert.equal(final.barMix[5], undefined)
  assert.equal(final.barPatterns[5], undefined)
})

test('Long selections cycle snapshots in bar order and stop at the last selected bar', () => {
  const s = fixture()
  const sequence = captureBars(s, [1, 0])
  const full = pastePlan(sequence, [2, 3, 4, 5, 6, 7], 8)
  assert.deepEqual(full, { targets: [2, 3, 4, 5, 6, 7], repeating: true, cycles: 3, remainder: 0 })
  const partial = pastePlan(sequence, [6, 2, 7, 4, 3], 8)
  assert.deepEqual(partial, { targets: [2, 3, 4, 6, 7], repeating: true, cycles: 2, remainder: 1 })
  assert.equal(pastePlan(sequence, [2], 8).repeating, false)
  for (const { targets } of [full, partial]) {
    const patch = replaceBarSettings(s, targets, sequence)
    assert.ok(validMix(patch) && validBars(patch.barPatterns))
    assert.deepEqual(Object.keys(patch).sort(), ['barMix', 'barPatterns'])
    for (const [index, bar] of targets.entries()) {
      assert.deepEqual(patch.barPatterns[bar], s.barPatterns[index % 2])
      assert.deepEqual(patch.barMix[bar], s.barMix[index % 2])
    }
    assert.equal(replaceBarSettings({ ...s, ...patch }, targets, sequence), null)
    patch.barMix[2][1].volume = 0.17
    patch.barPatterns[2].bass = 'walking'
    assert.equal(patch.barMix[4][1].volume, 0)
    assert.equal(patch.barPatterns[4].bass, 'octave')
    if (targets === partial.targets) {
      assert.equal(patch.barPatterns[5], undefined)
      assert.equal(patch.barMix[5], undefined)
    }
  }
  assert.deepEqual(s, fixture())
})

test('Overlapping repeated paste uses captured defaults and clears every inherited row', () => {
  const s = fixture()
  const sequence = captureBars(s, [0, 1, 2])
  const targets = [1, 2, 3, 4, 5, 6, 7]
  const changed = replaceBarSettings(s, targets, captureBar(s, 0))
  const result = replaceBarSettings({ ...s, ...changed }, targets, sequence)
  for (const [i, target] of targets.entries()) {
    assert.deepEqual(result.barPatterns[target], s.barPatterns[i % 3])
    assert.deepEqual(result.barMix[target], s.barMix[i % 3])
  }
  assert.equal(replaceBarSettings(s, [3, 4], sequence), null)
  const all = Array.from({ length: 2048 }, (_, i) => i)
  const long = replaceBarSettings(s, all, sequence)
  assert.ok(validMix(long) && validBars(long.barPatterns))
  assert.deepEqual(long.barMix[2047], s.barMix[1])
  assert.deepEqual(long.barPatterns[2047], s.barPatterns[1])
})

test('All 2048 paste choices preserve every unselected field, including inheritance and silence', () => {
  const s = fixture()
  const original = structuredClone(s)
  const keys = [
    '0.program',
    '0.volume',
    '1.program',
    '1.volume',
    '1.pattern',
    '2.program',
    '2.volume',
    '2.pattern',
    '3.program',
    '3.volume',
    '3.pattern',
  ]
  const raw = (song, bar) => {
    const patterns = song.barPatterns[bar]
    const mix = song.barMix[bar]
    return [
      mix?.[0]?.program,
      mix?.[0]?.volume,
      mix?.[1]?.program,
      mix?.[1]?.volume,
      patterns?.chord,
      mix?.[2]?.program,
      mix?.[2]?.volume,
      patterns?.bass,
      mix?.[3]?.program,
      mix?.[3]?.volume,
      patterns?.drums,
    ]
  }
  for (const [from, to] of [
    [0, 1],
    [1, 0],
  ]) {
    const clip = captureBar(s, from)
    const before = raw(s, to),
      source = raw(s, from)
    for (let mask = 0; mask < 1 << keys.length; mask++) {
      const selected = new Set(keys.filter((_, i) => mask & (1 << i)))
      const patch = replaceBarSettings(s, to, clip, selected)
      const result = { ...s, ...patch }
      const expected = before.map((value, i) => (selected.has(keys[i]) ? source[i] : value))
      assert.deepEqual(raw(result, to), expected)
      assert.equal(result.cs, s.cs)
      assert.equal(result.notes, s.notes)
      assert.deepEqual(raw(result, from), source)
      assert.ok(validMix(result) && validBars(result.barPatterns))
      assert.equal(replaceBarSettings(result, to, clip, selected), null)
    }
  }
  assert.deepEqual(s, original)
})

test('A filtered repeat preserves distinct destination overrides, defaults and independent edits', () => {
  const s = fixture()
  const clip = captureBars(s, [0, 1])
  const all = replaceBarSettings(s, [2, 3, 4, 5, 6], captureBar(s, 0))
  const before = { ...s, ...all }
  before.barMix[3][3].program = 40
  before.barMix[3][1].volume = 0.88
  before.barPatterns[3].bass = 'walking'
  before.barMix[5][1].volume = 0.13
  before.barMix[5][3].program = 16
  const selected = new Set(['1.program', '2.volume', '3.pattern'])
  const patch = replaceBarSettings(before, [2, 3, 4, 5, 6], clip, selected)
  const result = { ...before, ...patch }
  for (const i of [3, 5]) {
    assert.equal(result.barMix[i][1].program, undefined)
    assert.equal(result.barMix[i][1].volume, before.barMix[i][1].volume)
    assert.equal(result.barMix[i][2].volume, undefined)
    assert.equal(result.barMix[i][2].program, 34)
    assert.equal(result.barPatterns[i].drums, 'off')
    assert.deepEqual(result.barMix[i][3], before.barMix[i][3])
    assert.equal(result.barPatterns[i].bass, before.barPatterns[i].bass)
  }
  for (const i of [2, 4, 6]) assert.equal(result.barMix[i], before.barMix[i])
  assert.equal(replaceBarSettings(before, [0, 1, 2], clip, new Set()), null)
  const cleared = replaceBarSettings(
    s,
    1,
    captureBar(s, 2),
    new Set(['0.volume', '3.program', '1.pattern']),
  )
  assert.equal(cleared.barMix[1], undefined)
  assert.deepEqual(cleared.barPatterns[1], { bass: 'off', drums: 'off' })
})
