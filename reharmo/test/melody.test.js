import assert from 'node:assert/strict'
import test from 'node:test'
import { dragNote, pitch, startOfCell, updateNotes } from '../src/melody.js'

test('Piano roll snaps to the correct cell, including both timeline ends', () => {
  assert.equal(pitch(60), 'C4')
  assert.equal(startOfCell(-1, 0.5, 32), 0)
  assert.equal(startOfCell(32, 0.125, 32), 31.875)
  const original = { t: 2, d: 0.5, p: 64, v: 0.75 }
  const g = { mode: 'draw', original, beat: 2.1, row: 64 }
  assert.deepEqual(dragNote(g, 0, 62, 0.5, 32), { ...original, t: 0, d: 2.5 })
  assert.deepEqual(dragNote({ ...g, mode: 'resize' }, -1, 62, 0.25, 32), { ...original, d: 0.25 })
  assert.deepEqual(dragNote({ ...g, mode: 'move' }, 40, 70, 0.5, 32), { ...original, t: 31.5, p: 70 })
})
test('Changing pitch alone preserves off-grid imported timing and velocity', () => {
  const original = { t: 0.15, p: 76, d: 0.413, v: 0.65 }
  const moved = dragNote({ mode: 'move', original, beat: 0.2, row: 76 }, 0.21, 75, 0.5, 8)
  assert.deepEqual(moved, { ...original, p: 75 })
})
test('Edit operations preserve order, prevent ambiguous overlaps and support empty rolls', () => {
  const a = { t: 1, d: 2, p: 62, v: 0.75 }
  const b = { ...a, t: 0, d: 1 }
  assert.deepEqual(updateNotes([a], null, b), [b, a])
  assert.equal(updateNotes([a], null, { ...b, d: 1.1 }), null)
  const c = { ...b, p: 64, d: 2 }
  assert.deepEqual(updateNotes([a], null, c), [c, a])
  assert.deepEqual(updateNotes([a], a, null), [])
  assert.deepEqual(updateNotes([], null, a), [a])
})
