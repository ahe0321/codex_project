import test from 'node:test'
import assert from 'node:assert/strict'
import { allPasteFields } from '../src/barClipboard.js'
import {
  makePreset,
  matchesPreset,
  presetNameLimit,
  readPresets,
  presetKey,
} from '../src/pastePresets.js'

test('Presets only keep stable field IDs for every nonempty combination', () => {
  const ids = [...allPasteFields]
  for (let mask = 1; mask < 1 << ids.length; mask++) {
    const subset = ids.filter((_, index) => mask & (1 << index))
    const selected = new Set([...subset].reverse())
    const preset = makePreset('  악기 조합  ', selected)
    assert.deepEqual(preset, { name: '악기 조합', fields: subset })
    assert.ok(matchesPreset(preset, selected))
    selected.clear()
    assert.ok(!matchesPreset(preset, selected))
    assert.deepEqual(preset.fields, subset)
  }
  assert.equal(makePreset('  ', allPasteFields), null)
  assert.equal(makePreset('가'.repeat(presetNameLimit + 1), allPasteFields), null)
  assert.equal(makePreset('비어 있음', new Set()), null)
  assert.equal(makePreset('없는 항목', new Set(['0.pattern'])), null)
})

test('Storage reads ignore unknown or duplicate fields, normalize names and tolerate blocked access', () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let raw = null
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem(key) {
          assert.equal(key, presetKey)
          return raw
        },
      },
    })
    assert.deepEqual(readPresets(), [])
    const preset = makePreset('드럼', new Set(['3.program', '3.pattern']))
    raw = JSON.stringify([
      {},
      null,
      { name: '잘못된 항목', fields: ['0.program', '0.pattern'] },
      { name: '중복 항목', fields: ['3.volume', '3.volume'] },
      preset,
      { name: '드럼'.normalize('NFD'), fields: ['0.program'] },
      { name: '피아노', fields: ['0.program'], song: 'discard' },
    ])
    assert.deepEqual(readPresets(), [preset, { name: '피아노', fields: ['0.program'] }])
    raw = '{}'
    assert.equal(readPresets(), null)
    raw = 'broken'
    assert.equal(readPresets(), null)
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw Error('blocked')
      },
    })
    assert.equal(readPresets(), null)
  } finally {
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior)
    else delete globalThis.localStorage
  }
})
