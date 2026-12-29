import { checkedBar, sameBars } from './barPresets.js'
import { melodyStyles } from './melodyPresets.js'
import { cleanName, presetNameLimit } from './pastePresets.js'

export const pairPresetKey = 'rihamo.pairPresets.v1'

export function pairName(value) {
  const name = typeof value === 'string' && cleanName(value)
  return name && name.length <= presetNameLimit && !/[\u0000-\u001f\u007f]/.test(name) ? name : ''
}

// Only the style ID and the complete arrangement are portable between songs.
// Even a preview cropped to a single bar retains the rest of the pattern.
export function snapshotPair(label, pair) {
  const name = pairName(label)
  const styleId = pair?.style?.id
  const presetName = pairName(pair?.preset?.name)
  const bars = pair?.preset?.bars
  if (
    !name ||
    !presetName ||
    !melodyStyles.some((s) => s.id === styleId) ||
    !Array.isArray(bars) ||
    !bars.length ||
    bars.length > 2048
  ) {
    throw new Error('조합 프리셋의 이름, 멜로디 스타일과 마디 설정을 확인하세요.')
  }
  return {
    name,
    styleId,
    preset: {
      name: presetName,
      bars: bars.map((bar) => {
        const { programs, volumes, patterns } = checkedBar(bar)
        return { programs: [...programs], volumes: [...volumes], patterns: [...patterns] }
      }),
    },
  }
}

export function restorePair(row, presets = []) {
  const style = melodyStyles.find((s) => s.id === row.styleId)
  const match = presets.find((p) => p.name === row.preset.name && sameBars(p, row.preset))
  return { name: row.name, style, preset: match ?? row.preset }
}

const fileFormat = 'rihamo-pair-presets'
const playlistFormat = 'rihamo-pair-playlists'
const sequenceFormat = 'rihamo-playlist-sequences'
const fileVersion = 1

// The same validation and field selection protect local and imported pairs.
function checkedPairs(rows) {
  if (!Array.isArray(rows)) throw new Error('조합 프리셋 목록을 확인하세요.')
  const names = new Set()
  return rows.map((row, index) => {
    if (!row || typeof row !== 'object') throw new Error(index + 1 + '번째 조합이 올바르지 않아요.')
    let item
    try {
      item = snapshotPair(row.name, restorePair(row))
    } catch (error) {
      throw new Error(index + 1 + '번째 조합을 읽을 수 없어요. ' + error.message)
    }
    if (names.has(item.name)) throw new Error('파일 안에 같은 이름의 조합이 두 개 이상 있어요.')
    names.add(item.name)
    return item
  })
}

function filePairs(rows) {
  const list = checkedPairs(rows)
  if (!list.length) throw new Error('파일에 조합 프리셋이 없어요.')
  return list
}

export function encodePairPresets(rows) {
  return JSON.stringify({ format: fileFormat, version: fileVersion, presets: filePairs(rows) })
}

function decodeFile(text, format, label) {
  let data
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('JSON 파일을 읽을 수 없어요. 파일이 손상되지 않았는지 확인하세요.')
  }
  if (data?.format !== format) throw new Error('리하모에서 내보낸 ' + label + ' JSON 파일을 선택하세요.')
  if (data.version !== fileVersion) throw new Error('지원하지 않는 ' + label + ' 파일 버전이에요.')
  return data.presets
}

export function decodePairPresets(text) {
  return filePairs(decodeFile(text, fileFormat, '조합 프리셋'))
}

export function samePair(a, b) {
  return a.styleId === b.styleId && a.preset.name === b.preset.name && sameBars(a.preset, b.preset)
}

export function readPairPresets() {
  try {
    return checkedPairs(JSON.parse(localStorage.getItem(pairPresetKey) ?? '[]'))
  } catch {
    return null
  }
}

// Store complete ordered snapshots. The song and audition range belong to the destination.
export const playlistKey = 'rihamo.pairPlaylists.v1'

function checkedPlaylist(row) {
  const name = pairName(row?.name)
  if (!name) throw new Error('비교 목록 이름을 확인하세요.')
  const pairs = checkedPairs(row.pairs)
  if (pairs.length < 2) throw new Error('조합을 두 개 이상 선택하세요.')
  return { name, pairs }
}

function checkedCollection(rows, check, label) {
  if (!Array.isArray(rows)) throw new Error(label + ' 형식을 확인하세요.')
  const names = new Set()
  return rows.map((row, index) => {
    try {
      const item = check(row)
      if (names.has(item.name)) throw new Error('같은 이름의 ' + label + '이 두 개 이상 있어요.')
      names.add(item.name)
      return item
    } catch (error) {
      throw new Error(index + 1 + '번째 ' + label + '을 읽을 수 없어요. ' + error.message)
    }
  })
}

function checkedPlaylists(rows) {
  return checkedCollection(rows, checkedPlaylist, '비교 목록')
}

function filePlaylists(rows) {
  const lists = checkedPlaylists(rows)
  if (!lists.length) throw new Error('파일에 자동 비교 목록이 없어요.')
  return lists
}

export function encodePlaylists(rows) {
  return JSON.stringify({ format: playlistFormat, version: fileVersion, presets: filePlaylists(rows) })
}

export function decodePlaylists(text) {
  return filePlaylists(decodeFile(text, playlistFormat, '자동 비교 목록'))
}

// Preserve every occurrence, even when consecutive lists share a pair name.
// The player uses one continuous loop clock for all of these entries.
export function playlistOrder(lists) {
  return lists.flatMap((list, i) =>
    list.pairs.map((row, j) => ({
      ...restorePair(row),
      playlist: {
        name: list.name,
        number: i + 1,
        total: lists.length,
        position: j + 1,
        length: list.pairs.length,
      },
    })),
  )
}

export function samePlaylist(a, b) {
  return (
    a.pairs.length === b.pairs.length &&
    a.pairs.every((pair, i) => pair.name === b.pairs[i].name && samePair(pair, b.pairs[i]))
  )
}

export function readPlaylists() {
  try {
    return checkedPlaylists(JSON.parse(localStorage.getItem(playlistKey) ?? '[]'))
  } catch {
    return null
  }
}

// Each sequence owns the lists as they were saved, independent of later library edits.
export const sequenceKey = 'rihamo.playlistSequences.v1'

function checkedSequence(row) {
  const name = pairName(row?.name)
  if (!name) throw new Error('이어 듣기 프리셋 이름을 확인하세요.')
  const lists = checkedPlaylists(row.lists)
  if (lists.length < 2) throw new Error('비교 목록을 두 개 이상 선택하세요.')
  return { name, lists }
}

function checkedSequences(rows) {
  return checkedCollection(rows, checkedSequence, '이어 듣기 프리셋')
}

function fileSequences(rows) {
  const sequences = checkedSequences(rows)
  if (!sequences.length) throw new Error('파일에 이어 듣기 프리셋이 없어요.')
  return sequences
}

export function encodeSequences(rows) {
  return JSON.stringify({ format: sequenceFormat, version: fileVersion, presets: fileSequences(rows) })
}

export function decodeSequences(text) {
  return fileSequences(decodeFile(text, sequenceFormat, '이어 듣기 프리셋'))
}

export function sameSequence(a, b) {
  return (
    a.lists.length === b.lists.length &&
    a.lists.every(
      (list, index) => list.name === b.lists[index].name && samePlaylist(list, b.lists[index]),
    )
  )
}

export function readSequences() {
  try {
    return checkedSequences(JSON.parse(localStorage.getItem(sequenceKey) ?? '[]'))
  } catch {
    return null
  }
}

export function updateSequence(expected, replacement) {
  return updateEntry(sequenceKey, readSequences(), expected, replacement && checkedSequence(replacement))
}

export function updatePlaylist(expected, replacement) {
  return updateEntry(playlistKey, readPlaylists(), expected, replacement && checkedPlaylist(replacement))
}

export function updatePairPreset(expected, replacement) {
  return updateEntry(pairPresetKey, readPairPresets(), expected, replacement)
}

// Re-read the library so simultaneous edits to other names survive a save.
function updateEntry(key, list, expected, replacement) {
  if (!list) throw new Error('목록을 읽을 수 없어요. 브라우저 저장 설정을 확인하세요.')
  const name = (replacement ?? expected).name
  const existing = list.find((row) => row.name === name)
  if (JSON.stringify(existing) !== JSON.stringify(expected))
    throw new Error('다른 창에서 저장한 내용이 바뀌었어요. 목록을 다시 열어 주세요.')
  const next = list.filter((row) => row.name !== name)
  if (replacement) next.unshift(replacement)
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    throw new Error('저장하지 못했어요. 브라우저의 저장 권한과 여유 공간을 확인하세요.')
  }
  return next
}
