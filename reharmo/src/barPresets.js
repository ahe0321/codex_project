import { replaceBarSettings } from './barClipboard.js'
import { lengthOf, noteEnd } from './harmony.js'
import { barSettings, parts, validBars } from './bars.js'
import { mixAt, validMix, validProgram } from './mix.js'
import { cleanName, presetNameLimit } from './pastePresets.js'

export const barPresetKey = 'rihamo.barPresets.v1'
const format = 'rihamo-bar-presets'

// Resolve inherited settings here. No song, source positions or audio are stored.
export function snapshotBars(song, indices) {
  return [...indices]
    .sort((a, b) => a - b)
    .map((index) => {
      const { ids, volumes } = mixAt(song, index)
      const patterns = barSettings(song, index)
      return { programs: [...ids], volumes: [...volumes], patterns: parts.map((part) => patterns[part]) }
    })
}

// Pin every applied value, including silence and values matching the new song's defaults.
export function presetClips(bars) {
  return bars.map(({ programs, volumes, patterns }) => ({
    tracks: programs.map((program, i) => ({
      program,
      volume: volumes[i],
      customProgram: true,
      customVolume: true,
    })),
    patterns: patterns.map((id) => ({ id, custom: true })),
  }))
}

// Keep the original musical timeline, including any gaps between selected bars.
// Clipping the notes or chords here would change sustained notes and voice leading.
export function presetAudition(song, targets, clips, fields, original = false) {
  if (!targets.length || !clips.length || targets.length < clips.length) return null
  const from = targets[0] * 4
  const end = Math.min((targets.at(-1) + 1) * 4, Math.max(lengthOf(song.cs), noteEnd(song.notes)))
  if (from < 0 || from >= end) return null
  const patch = original ? null : replaceBarSettings(song, targets, clips, fields)
  return { project: patch ? { ...song, ...patch } : song, from, end }
}

export function checkedBar(bar) {
  const { programs, volumes, patterns } = bar ?? {}
  if (
    !Array.isArray(programs) ||
    programs.length !== 4 ||
    !programs.every((id, i) => validProgram(i, id)) ||
    !Array.isArray(volumes) ||
    !validMix({ volumes }) ||
    !Array.isArray(patterns) ||
    patterns.length !== parts.length ||
    !validBars({ 0: Object.fromEntries(parts.map((part, i) => [part, patterns[i]])) })
  ) {
    throw new Error('악기, 볼륨 또는 반주 패턴이 올바르지 않아요.')
  }
  return { programs, volumes, patterns }
}

function checkedList(rows) {
  if (!Array.isArray(rows)) throw new Error('마디 프리셋 목록을 확인하세요.')
  const names = new Set()
  return rows.map((row) => {
    const name = typeof row?.name === 'string' && cleanName(row.name)
    if (
      !name ||
      name.length > presetNameLimit ||
      /[\u0000-\u001f\u007f]/.test(name) ||
      names.has(name) ||
      !Array.isArray(row.bars) ||
      !row.bars.length ||
      row.bars.length > 2048
    )
      throw new Error('마디 프리셋 이름 또는 마디 수가 올바르지 않아요.')
    names.add(name)
    return { name, bars: row.bars.map(checkedBar) }
  })
}

export function readBarPresets() {
  try {
    return checkedList(JSON.parse(localStorage.getItem(barPresetKey) ?? '[]'))
  } catch {
    return null
  }
}

export function encodeBarPresets(rows) {
  return JSON.stringify({ format, version: 1, presets: checkedList(rows) })
}

export function decodeBarPresets(text) {
  let data
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('JSON 파일을 읽을 수 없어요.')
  }
  if (data?.format !== format) throw new Error('리하모에서 내보낸 마디 프리셋 JSON 파일을 선택하세요.')
  if (data.version !== 1) throw new Error('지원하지 않는 마디 프리셋 파일 버전이에요.')
  if (!data.presets?.length) throw new Error('파일에 마디 프리셋이 없어요.')
  return checkedList(data.presets)
}

export const sameBars = (a, b) => JSON.stringify(a.bars) === JSON.stringify(b.bars)
