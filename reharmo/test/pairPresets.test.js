import test from 'node:test'
import assert from 'node:assert/strict'
import { melodyStyles, melodyTake } from '../src/melodyPresets.js'
import {
  pairPresetKey,
  playlistKey,
  sequenceKey,
  encodeSequences,
  decodeSequences,
  sameSequence,
  readSequences,
  updateSequence,
  playlistOrder,
  encodePlaylists,
  decodePlaylists,
  samePlaylist,
  readPlaylists,
  updatePlaylist,
  decodePairPresets,
  encodePairPresets,
  samePair,
  readPairPresets,
  restorePair,
  snapshotPair,
  updatePairPreset,
} from '../src/pairPresets.js'
import { planPresetImport } from '../src/pastePresets.js'
import { pairedTakes } from '../src/pairedTakes.js'
import { sample, chord } from '../src/harmony.js'
import { snapshotBars } from '../src/barPresets.js'
import examples from '../src/barExamples.json' with { type: 'json' }

const pair = { style: melodyStyles[2], preset: examples.presets[0] }
function storage(t) {
  const data = new Map()
  globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
  t.after(() => {
    delete globalThis.localStorage
  })
  return data
}

test('named pairs store a full arrangement by value and only a melody style ID', () => {
  const source = structuredClone(pair)
  const saved = snapshotPair('  후렴  ', { ...source, project: sample() })
  source.preset.bars[0].volumes[0] = 0
  source.preset.bars[1].patterns[1] = 'off'
  assert.deepEqual(saved, { name: '후렴', styleId: 'wave', preset: examples.presets[0] })
  const restored = restorePair(saved, [source.preset])
  assert.equal(restored.style, pair.style)
  assert.deepEqual(restored.preset, pair.preset)
  assert.notEqual(restored.preset, source.preset)
  const song = { ...sample(), bpm: 136, cs: [chord(1, 'm7'), chord(4, '7'), chord(9, 'M7')], notes: [] }
  const [take] = pairedTakes(song, [restored], 0, 2)
  assert.deepEqual(take.project.notes, melodyTake(song, pair.style, 0, 2).generated)
  assert.equal(take.project.cs, song.cs)
  assert.equal(take.project.bpm, 136)
  assert.deepEqual(snapshotBars(take.project, [0, 1, 2]), [...pair.preset.bars, pair.preset.bars[0]])
})

test('names, style IDs and all stored bars must be valid', () => {
  for (const bad of [' ', 'a'.repeat(41), '줄\n바꿈']) assert.throws(() => snapshotPair(bad, pair))
  assert.throws(() => snapshotPair('a', { ...pair, style: { id: 'unknown' } }))
  assert.throws(() => snapshotPair('a', { ...pair, preset: { name: 'bad', bars: [] } }))
  const invalid = structuredClone(pair)
  invalid.preset.bars[1].volumes[0] = 1.1
  assert.throws(() => snapshotPair('a', invalid))
})

test('overwrites and deletes check the current value and preserve unrelated entries', (t) => {
  storage(t)
  const a = snapshotPair('a', pair)
  const b = snapshotPair('b', pair)
  const changed = snapshotPair('a', { ...pair, style: melodyStyles[0] })
  updatePairPreset(undefined, a)
  updatePairPreset(undefined, b)
  assert.deepEqual(readPairPresets(), [b, a])
  assert.throws(() => updatePairPreset(undefined, changed))
  updatePairPreset(a, changed)
  assert.throws(() => updatePairPreset(a))
  assert.deepEqual(readPairPresets(), [changed, b])
  updatePairPreset(changed)
  assert.deepEqual(readPairPresets(), [b])
})

test('malformed or unavailable storage cannot be overwritten silently', (t) => {
  const data = storage(t)
  const saved = snapshotPair('a', pair)
  for (const raw of [
    '{',
    'null',
    '{}',
    JSON.stringify([saved, saved]),
    JSON.stringify([{ ...saved, styleId: 'unknown' }]),
  ]) {
    data.set(pairPresetKey, raw)
    assert.equal(readPairPresets(), null)
    assert.throws(() => updatePairPreset(undefined, saved))
    assert.equal(data.get(pairPresetKey), raw)
  }
  data.clear()
  globalThis.localStorage.setItem = () => {
    throw new Error('quota')
  }
  assert.throws(() => updatePairPreset(undefined, saved), /저장하지 못했어요/)
  assert.deepEqual(readPairPresets(), [])
})

test('portable pair files round-trip complete snapshots without song, clipboard or UI data', () => {
  const a = snapshotPair('내 후렴 🎹', pair)
  const b = snapshotPair('스윙', { style: melodyStyles[3], preset: examples.presets[1] })
  const noisy = structuredClone(a)
  noisy.project = sample()
  noisy.preset.bars[0].clipboard = { secret: true }
  const encoded = encodePairPresets([noisy, b])
  assert.deepEqual(JSON.parse(encoded), { format: 'rihamo-pair-presets', version: 1, presets: [a, b] })
  const decoded = decodePairPresets('\uFEFF' + encoded)
  assert.deepEqual(decoded, [a, b])
  assert.deepEqual(restorePair(decoded[0]), { name: a.name, ...pair })
})

test('invalid pair files reject the entire batch before storage can change', (t) => {
  const data = storage(t)
  const a = snapshotPair('첫 번째', pair)
  updatePairPreset(undefined, a)
  const original = data.get(pairPresetKey)
  const input = JSON.parse(encodePairPresets([a]))
  for (const invalid of [
    '{',
    'null',
    JSON.stringify(examples),
    JSON.stringify({ ...input, version: 2 }),
    JSON.stringify({ ...input, presets: [] }),
    JSON.stringify({ ...input, presets: [a, { ...a, name: ' 첫 번째 ' }] }),
  ]) {
    assert.throws(() => decodePairPresets(invalid))
  }
  for (const corrupt of [
    (row) => {
      row.styleId = 'unknown'
    },
    (row) => {
      row.name = '  '
    },
    (row) => {
      row.preset.name = ''
    },
    (row) => {
      row.preset.bars[1].volumes[0] = -1
    },
    (row) => {
      row.preset.bars[1].programs[3] = 111
    },
    (row) => {
      row.preset.bars[0].patterns[0] = 'unknown'
    },
    (row) => {
      row.preset.bars = []
    },
    (row) => {
      row.preset.bars = Array(2049).fill(row.preset.bars[0])
    },
  ]) {
    const bad = structuredClone(a)
    bad.name = '두 번째'
    corrupt(bad)
    assert.throws(() => decodePairPresets(JSON.stringify({ ...input, presets: [a, bad] })), /2번째/)
  }
  assert.equal(data.get(pairPresetKey), original)
})

test('same title with changed style or bar settings gets a free suffix, and reimport is idempotent', () => {
  const a = snapshotPair('후렴', pair)
  const b = snapshotPair('후렴', { ...pair, style: melodyStyles[0] })
  const c = structuredClone(a)
  c.preset.bars[1].volumes[3] = 0
  assert.equal(samePair(a, b), false)
  assert.equal(samePair(a, c), false)
  const [renamed] = planPresetImport([a], [b], samePair)
  assert.equal(renamed.preset.name, '후렴 (2)')
  const stored = [a, renamed.preset]
  assert.equal(planPresetImport(stored, [c], samePair)[0].preset.name, '후렴 (3)')
  assert.ok(planPresetImport(stored, [b], samePair)[0].duplicate)
  assert.ok(planPresetImport(stored, [a], samePair)[0].duplicate)
})

test('playlists keep ordered pair snapshots independent of the original library and song', (t) => {
  const data = storage(t)
  const a = snapshotPair('첫째', pair)
  const b = snapshotPair('둘째', { style: melodyStyles[3], preset: examples.presets[1] })
  updatePairPreset(undefined, a)
  updatePairPreset(undefined, b)
  const source = { name: '  후보  ', pairs: [{ ...b, project: sample() }, a], start: 4, end: 6 }
  const expected = { name: '후보', pairs: structuredClone([b, a]) }
  const [playlist] = updatePlaylist(undefined, source)
  updatePairPreset(a)
  updatePairPreset(b)
  a.preset.bars[0].volumes[0] = 0
  assert.deepEqual(playlist, expected)
  assert.deepEqual(readPlaylists(), [expected])
  assert.deepEqual(JSON.parse(data.get(playlistKey)), [expected])
  assert.deepEqual(readPairPresets(), [])
})

test('playlist updates protect concurrent edits, duplicates, invalid data and storage failures', (t) => {
  const data = storage(t)
  const a = snapshotPair('A', pair)
  const b = snapshotPair('B', pair)
  const first = { name: '목록', pairs: [b, a] }
  const second = { name: '다른 목록', pairs: [a, b] }
  const edit = { ...first, pairs: [a, b] }
  updatePlaylist(undefined, first)
  updatePlaylist(undefined, second)
  assert.throws(() => updatePlaylist(undefined, edit))
  updatePlaylist(first, edit)
  assert.throws(() => updatePlaylist(first))
  assert.deepEqual(readPlaylists(), [edit, second])
  updatePlaylist(edit)
  assert.deepEqual(readPlaylists(), [second])
  for (const bad of [
    { ...first, name: '  ' },
    { ...first, pairs: [a] },
    { ...first, pairs: [b, b] },
    { ...first, pairs: [b, { ...a, styleId: 'missing' }] },
  ]) {
    assert.throws(() => updatePlaylist(undefined, bad))
    assert.deepEqual(readPlaylists(), [second])
  }
  for (const raw of [
    '{',
    'null',
    '{}',
    JSON.stringify([first, first]),
    JSON.stringify([{ ...first, pairs: [b] }]),
  ]) {
    data.set(playlistKey, raw)
    assert.equal(readPlaylists(), null)
    assert.throws(() => updatePlaylist(undefined, first))
    assert.equal(data.get(playlistKey), raw)
  }
  data.clear()
  globalThis.localStorage.setItem = () => {
    throw new Error('quota')
  }
  assert.throws(() => updatePlaylist(undefined, first), /저장하지 못했어요/)
  assert.deepEqual(readPlaylists(), [])
})

test('playlist files contain just the titles and ordered complete snapshots', () => {
  const a = snapshotPair('물결', pair)
  const b = snapshotPair('스윙', { style: melodyStyles[3], preset: examples.presets[1] })
  const rows = [
    { name: '늦은 밤 🌙', pairs: [b, a] },
    { name: '아침', pairs: [a, b] },
  ]
  const noisy = structuredClone(rows)
  Object.assign(noisy[0], { song: sample(), start: 12, end: 16 })
  noisy[1].pairs[0].preset.bars[1].extra = 'discard'
  const file = encodePlaylists(noisy)
  assert.deepEqual(JSON.parse(file), { format: 'rihamo-pair-playlists', version: 1, presets: rows })
  assert.deepEqual(decodePlaylists('\uFEFF' + file), rows)
  assert.throws(() => decodePairPresets(file))
  assert.throws(() => decodePlaylists(encodePairPresets([a, b])))
})

test('malformed playlist files are rejected in full, including nested pair or bar errors', () => {
  const a = snapshotPair('A', pair)
  const b = snapshotPair('B', pair)
  const list = { name: '밤', pairs: [a, b] }
  const data = JSON.parse(encodePlaylists([list]))
  for (const bad of [
    '{',
    'null',
    '[]',
    JSON.stringify({ ...data, version: 2 }),
    JSON.stringify({ ...data, format: 'other' }),
  ])
    assert.throws(() => decodePlaylists(bad))
  const broken = structuredClone(b)
  broken.preset.bars[1].patterns[1] = 'unknown'
  for (const rows of [
    null,
    [],
    {},
    [list, list],
    [list, { name: ' 밤 ', pairs: [b, a] }],
    [list, { name: '낮', pairs: [a] }],
    [list, { name: '낮', pairs: [a, a] }],
    [list, { name: '낮', pairs: [a, broken] }],
  ]) {
    assert.throws(() => encodePlaylists(rows))
    assert.throws(() => decodePlaylists(JSON.stringify({ ...data, presets: rows })))
  }
})

test('playlist conflict detection includes pair order, names, styles and each bar', () => {
  const original = { name: '비교', pairs: [snapshotPair('A', pair), snapshotPair('B', pair)] }
  for (const change of [
    (pairs) => pairs.reverse(),
    (pairs) => {
      pairs[1].name = '다른 이름'
    },
    (pairs) => {
      pairs[1].styleId = 'pop'
    },
    (pairs) => {
      pairs[1].preset.bars[1].volumes[2] = 0
    },
  ]) {
    const next = structuredClone(original)
    change(next.pairs)
    const [result] = planPresetImport([original], [next], samePlaylist)
    assert.equal(result.preset.name, '비교 (2)')
    assert.equal(result.duplicate, false)
    assert.equal(planPresetImport([original, result.preset], [next], samePlaylist)[0].duplicate, true)
  }
})

test('a sequence preserves both levels of order and settings without song or source libraries', (t) => {
  const data = storage(t)
  const a = snapshotPair('후렴', pair)
  const b = snapshotPair('엔딩', { style: melodyStyles[3], preset: examples.presets[1] })
  const c = snapshotPair('엔딩', { style: melodyStyles[1], preset: examples.presets[2] })
  const lists = [
    { name: '둘', pairs: [a, b] },
    { name: '하나', pairs: [c, a] },
  ]
  const expected = structuredClone({ name: '두 목록', lists })
  const [saved] = updateSequence(undefined, {
    name: '  두 목록  ',
    lists,
    song: sample(),
    start: 3,
    end: 5,
  })
  lists.reverse()
  a.preset.bars[0].volumes[0] = 0
  assert.deepEqual(saved, expected)
  assert.deepEqual(readSequences(), [expected])
  assert.deepEqual([...data.keys()], [sequenceKey])
  assert.deepEqual(
    playlistOrder(saved.lists).map((p) => [p.playlist.name, p.name, p.style.id]),
    [
      ['둘', '후렴', 'wave'],
      ['둘', '엔딩', 'swing'],
      ['하나', '엔딩', 'pop'],
      ['하나', '후렴', 'wave'],
    ],
  )
})

test('invalid sequences, stale writes and quota failures preserve stored presets', (t) => {
  const data = storage(t)
  const a = snapshotPair('A', pair)
  const b = snapshotPair('B', pair)
  const first = { name: '하나', pairs: [a, b] }
  const second = { name: '둘', pairs: [b, a] }
  const entry = { name: '순서', lists: [first, second] }
  const reverse = { name: entry.name, lists: [second, first] }
  updateSequence(undefined, entry)
  for (const bad of [
    { ...entry, name: ' ' },
    { ...entry, lists: [first] },
    { ...entry, lists: [first, first] },
    { ...entry, lists: [first, { name: '둘', pairs: [a, a] }] },
  ]) {
    assert.throws(() => updateSequence(entry, bad))
    assert.deepEqual(readSequences(), [entry])
  }
  updateSequence(entry, reverse)
  assert.throws(() => updateSequence(entry))
  assert.deepEqual(readSequences(), [reverse])
  for (const raw of [
    '{',
    'null',
    '{}',
    JSON.stringify([entry, entry]),
    JSON.stringify([{ ...entry, lists: [] }]),
  ]) {
    data.set(sequenceKey, raw)
    assert.equal(readSequences(), null)
    assert.throws(() => updateSequence(undefined, entry))
    assert.equal(data.get(sequenceKey), raw)
  }
  data.set(sequenceKey, JSON.stringify([reverse]))
  globalThis.localStorage.setItem = () => {
    throw new Error('quota')
  }
  assert.throws(() => updateSequence(reverse, entry), /저장하지 못했어요/)
  assert.deepEqual(readSequences(), [reverse])
})

function sequenceFixture() {
  const a = snapshotPair('후렴', pair)
  const b = snapshotPair('엔딩', { style: melodyStyles[3], preset: examples.presets[1] })
  const lists = [
    { name: '첫 목록', pairs: [a, b] },
    { name: '둘째 목록', pairs: [b, a] },
  ]
  return structuredClone({ name: '비교 🎹', lists })
}

test('sequence files retain order and full nested snapshots and exclude the source project', () => {
  const entry = sequenceFixture()
  const noisy = structuredClone(entry)
  noisy.song = sample()
  noisy.start = 3
  noisy.lists[0].end = 5
  noisy.lists[1].pairs[0].preview = true
  noisy.lists[1].pairs[1].preset.bars[1].extra = 'discard'
  const file = encodeSequences([noisy])
  assert.deepEqual(JSON.parse(file), {
    format: 'rihamo-playlist-sequences',
    version: 1,
    presets: [entry],
  })
  assert.deepEqual(decodeSequences('\uFEFF' + file), [entry])
  assert.throws(() => decodePlaylists(file))
  assert.throws(() => decodeSequences(encodePlaylists(entry.lists)))
})

test('invalid sequence files fail as a whole before import', () => {
  const entry = sequenceFixture()
  const data = JSON.parse(encodeSequences([entry]))
  for (const bad of [
    '{',
    'null',
    '[]',
    JSON.stringify({ ...data, version: 2 }),
    JSON.stringify({ ...data, format: 'other' }),
  ])
    assert.throws(() => decodeSequences(bad))
  const bad = sequenceFixture()
  bad.name = '다른 프리셋'
  bad.lists[1].pairs[1].preset.bars[1].patterns[0] = 'unknown'
  for (const presets of [
    null,
    [],
    {},
    [entry, entry],
    [entry, { ...entry, name: '  ' }],
    [entry, { ...entry, name: '하나', lists: entry.lists.slice(0, 1) }],
    [entry, bad],
  ]) {
    assert.throws(() => encodeSequences(presets))
    assert.throws(() => decodeSequences(JSON.stringify({ ...data, presets })))
  }
})

test('reimports match both levels of ordering, names and nested arrangements', () => {
  const entry = sequenceFixture()
  for (const change of [
    (lists) => lists.reverse(),
    (lists) => {
      lists[1].name = '다른 목록'
    },
    (lists) => lists[1].pairs.reverse(),
    (lists) => {
      lists[0].pairs[0].name = '다른 조합'
    },
    (lists) => {
      lists[1].pairs[0].styleId = 'pop'
    },
    (lists) => {
      lists[1].pairs[1].preset.bars[1].volumes[0] = 0
    },
  ]) {
    const incoming = sequenceFixture()
    change(incoming.lists)
    const [row] = planPresetImport([entry], [incoming], sameSequence)
    assert.equal(row.duplicate, false)
    assert.equal(row.preset.name, '비교 🎹 (2)')
    assert.equal(planPresetImport([entry, row.preset], [incoming], sameSequence)[0].duplicate, true)
  }
})
