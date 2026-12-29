import { allPasteFields } from './barClipboard.js'

// Store only stable field IDs. Source bars, values and phrase data stay out of the library.
export const presetKey = 'rihamo.pastePresets.v1'
export const presetNameLimit = 40
export const cleanName = (value) => value.trim().normalize('NFC')

export function makePreset(name, selected) {
  const label = cleanName(name)
  const fields = [...allPasteFields].filter((id) => selected.has(id))
  if (!label || label.length > presetNameLimit || !fields.length) return null
  return { name: label, fields }
}

export function matchesPreset(preset, selected) {
  return preset.fields.length === selected.size && preset.fields.every((id) => selected.has(id))
}

export function readPresets() {
  try {
    const raw = localStorage.getItem(presetKey)
    const list = raw === null ? [] : JSON.parse(raw)
    if (!Array.isArray(list)) return null
    const result = []
    const names = new Set()
    for (const row of list) {
      if (typeof row?.name !== 'string' || !Array.isArray(row.fields)) continue
      const preset = makePreset(row.name, new Set(row.fields))
      if (!preset || preset.fields.length !== row.fields.length || names.has(preset.name)) continue
      names.add(preset.name)
      result.push(preset)
    }
    return result
  } catch {
    return null
  }
}

const fileFormat = 'rihamo-paste-presets'
const version = 1

// Files and local storage share the same canonical field IDs. A file is
// validated as a unit before any part of it can enter browser storage.
function fileRows(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('파일에 붙여넣기 프리셋이 없어요.')
  const names = new Set()
  return list.map((row, i) => {
    const preset =
      typeof row?.name === 'string' && Array.isArray(row.fields)
        ? makePreset(row.name, new Set(row.fields))
        : null
    if (
      !preset ||
      preset.fields.length !== row.fields.length ||
      names.has(preset.name) ||
      /[\u0000-\u001f\u007f]/.test(preset.name)
    ) {
      throw new Error(i + 1 + '번째 프리셋의 이름이나 선택 항목이 올바르지 않아요.')
    }
    names.add(preset.name)
    return preset
  })
}

export function encodePresetFile(rows) {
  return JSON.stringify({ format: fileFormat, version, presets: fileRows(rows) }, null, 2)
}

export function decodePresetFile(text) {
  let data
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('JSON 파일을 읽을 수 없어요. 파일이 손상되지 않았는지 확인하세요.')
  }
  if (data?.format !== fileFormat)
    throw new Error('리하모에서 내보낸 붙여넣기 프리셋 JSON 파일을 선택하세요.')
  if (data.version !== version) throw new Error('지원하지 않는 프리셋 파일 버전이에요.')
  return fileRows(data.presets)
}

// Reserve names that already belong to a different row in the incoming
// file. Reimporting a renamed copy should find the same preset again.
function sameFields(a, b) {
  return matchesPreset(a, new Set(b.fields))
}

export function planPresetImport(stored, incoming, same = sameFields) {
  const known = new Map(stored.map((row) => [row.name, row]))
  const reserved = new Set(incoming.map((row) => row.name))
  return incoming.map((row) => {
    let name = row.name
    let counter = 2
    while (known.has(name) || (name !== row.name && reserved.has(name))) {
      const match = known.get(name)
      if (match && same(match, row)) return { original: row.name, preset: match, duplicate: true }
      const suffix = ' (' + counter++ + ')'
      const base = row.name
        .slice(0, presetNameLimit - suffix.length)
        .replace(/[\uD800-\uDBFF]$/, '')
        .trimEnd()
      name = base + suffix
    }
    const preset = { ...row, name }
    known.set(name, preset)
    return { original: row.name, preset, duplicate: false }
  })
}
