import test from 'node:test'
import assert from 'node:assert/strict'
import {
  encodePresetFile,
  decodePresetFile,
  planPresetImport,
  presetNameLimit,
} from '../src/pastePresets.js'

const preset = { name: '리듬 🎹', fields: ['2.volume', '3.pattern'] }
const other = { name: '악기', fields: ['0.program'] }
const file = { format: 'rihamo-paste-presets', version: 1, presets: [preset, other] }

test('portable JSON exports only the names and canonical field IDs', () => {
  const raw = encodePresetFile([
    { ...preset, fields: ['3.pattern', '2.volume'], volume: 0.42, sourceBars: [1, 2] },
    { ...other, notes: [72], name: ' 악기 '.normalize('NFD') },
  ])
  assert.deepEqual(JSON.parse(raw), file)
  assert.deepEqual(decodePresetFile('\uFEFF' + raw), file.presets)
  assert.deepEqual(decodePresetFile(encodePresetFile([other])), [other])
})

test('reject corrupt, unrelated, empty and unsupported files before planning import', () => {
  for (const input of [
    '{',
    'null',
    '[]',
    '{"phrases":[]}',
    JSON.stringify({ ...file, version: 2 }),
    JSON.stringify({ ...file, presets: [] }),
  ])
    assert.throws(() => decodePresetFile(input))
})

test('one invalid row rejects the entire file, including duplicate names and fields', () => {
  for (const bad of [
    null,
    { name: '   ' },
    { name: 'a'.repeat(presetNameLimit + 1) },
    { name: 'a\nb' },
    { name: preset.name.normalize('NFD') },
    { fields: [] },
    { fields: ['0.pattern'] },
    { fields: ['2.volume', '2.volume'] },
    { fields: [null] },
    { fields: '2.volume' },
  ]) {
    const presets = [preset, bad && { ...other, ...bad }]
    assert.throws(() => decodePresetFile(JSON.stringify({ ...file, presets })), /2번째/)
  }
})

test('preserve existing names, reserve incoming names and skip subsequent imports', () => {
  const stored = [{ ...other, name: preset.name }, other]
  const incoming = [preset, { ...other, name: preset.name + ' (2)' }, other]
  const before = structuredClone([stored, incoming])
  const plan = planPresetImport(stored, incoming)
  assert.deepEqual(
    plan.map((row) => row.preset.name),
    ['리듬 🎹 (3)', '리듬 🎹 (2)', '악기'],
  )
  assert.deepEqual(
    plan.map((row) => row.duplicate),
    [false, false, true],
  )
  assert.deepEqual([stored, incoming], before)
  const merged = [...plan.filter((r) => !r.duplicate).map((r) => r.preset), ...stored]
  assert.ok(planPresetImport(merged, incoming).every((r) => r.duplicate))
})

test('conflict suffix fits a full-length name without splitting an emoji', () => {
  const name = '가'.repeat(35) + '🎹abc'
  const [row] = planPresetImport([{ ...other, name }], [{ ...preset, name }])
  assert.equal(row.preset.name, '가'.repeat(35) + ' (2)')
  assert.ok(row.preset.name.length <= presetNameLimit)
})
