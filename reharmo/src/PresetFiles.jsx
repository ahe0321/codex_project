import React, { useMemo, useRef, useState } from 'react'
import { Download, FileJson, Upload } from 'lucide-react'
import { download } from './Panels'
import { pasteSummary } from './PasteOptions'
import {
  decodePresetFile,
  encodePresetFile,
  planPresetImport,
  presetKey,
  readPresets,
} from './pastePresets'

import { barPresetKey, readBarPresets, encodeBarPresets, decodeBarPresets, sameBars } from './barPresets'

import {
  pairPresetKey,
  readPairPresets,
  encodePairPresets,
  decodePairPresets,
  restorePair,
  samePair,
  playlistKey,
  readPlaylists,
  encodePlaylists,
  decodePlaylists,
  samePlaylist,
  sequenceKey,
  readSequences,
  encodeSequences,
  decodeSequences,
  sameSequence,
} from './pairPresets'

const optionsFile = {
  destination: '내 프리셋',
  prompt: '리하모에서 내보낸 JSON 파일을 선택하세요.',
  key: presetKey,
  read: readPresets,
  decode: decodePresetFile,
  encode: encodePresetFile,
  filename: '리하모-붙여넣기-프리셋.json',
  summary: (preset) => pasteSummary(new Set(preset.fields)),
  empty:
    '저장한 프리셋이 없어요. 마디 설정을 복사한 뒤 ‘붙여넣기 옵션’에서 새 프리셋을 저장할 수 있어요.',
  note: '프리셋 이름과 체크한 항목만 저장해요. 음표, 코드 진행, 실제 악기와 볼륨 값은 포함하지 않아요.',
}
const barsFile = {
  destination: '마디 프리셋',
  prompt: '마디 프리셋 JSON 파일을 선택하세요.',
  key: barPresetKey,
  read: readBarPresets,
  decode: decodeBarPresets,
  encode: encodeBarPresets,
  same: sameBars,
  filename: '리하모-마디-프리셋.json',
  summary: (preset) => preset.bars.length + '개 마디 · 악기, 볼륨, 반주 패턴',
  empty: '저장한 마디 프리셋이 없어요. ‘새로 저장’에서 마디 설정을 저장하세요.',
  note: '마디별 악기, 볼륨, 반주 패턴을 저장해요. 음표와 코드 진행은 포함하지 않아요.',
}

const pairsFile = {
  key: pairPresetKey,
  read: readPairPresets,
  decode: decodePairPresets,
  encode: encodePairPresets,
  same: samePair,
  filename: '리하모-조합-프리셋.json',
  destination: '저장한 조합',
  prompt: '조합 프리셋 JSON 파일을 선택하세요.',
  summary: (row) =>
    restorePair(row).style.name + ' + ' + row.preset.name + ' · ' + row.preset.bars.length + '개 마디',
  empty:
    '저장한 조합이 없어요. 다른 기기에서 내보낸 파일을 불러오거나 비교 목록의 책갈피로 조합을 저장하세요.',
  note: '멜로디 스타일과 마디별 악기·볼륨·반주 패턴을 함께 저장해요. 곡의 음표와 코드 진행은 포함하지 않아요.',
}

const playlistsFile = {
  key: playlistKey,
  read: readPlaylists,
  decode: decodePlaylists,
  encode: encodePlaylists,
  same: samePlaylist,
  filename: '리하모-자동-비교-목록.json',
  destination: '저장한 비교 목록',
  prompt: '자동 비교 목록 JSON 파일을 선택하세요.',
  summary: (row) =>
    '조합 ' + row.pairs.length + '개 · ' + row.pairs.map((pair) => pair.name).join(' → '),
  empty: '저장한 비교 목록이 없어요. 파일을 불러오거나 ‘목록 저장’으로 새 목록을 만드세요.',
  note: '재생 순서와 각 조합의 멜로디 스타일, 마디별 악기·볼륨·반주 패턴을 저장해요. 곡과 재생 구간은 포함하지 않아요.',
}

const sequencesFile = {
  key: sequenceKey,
  read: readSequences,
  decode: decodeSequences,
  encode: encodeSequences,
  same: sameSequence,
  filename: '리하모-이어-듣기-프리셋.json',
  destination: '저장한 이어 듣기 프리셋',
  prompt: '이어 듣기 프리셋 JSON 파일을 선택하세요.',
  summary: ({ lists }) =>
    '목록 ' +
    lists.length +
    '개 · 조합 ' +
    lists.reduce((sum, list) => sum + list.pairs.length, 0) +
    '개 · ' +
    lists.map((list) => list.name).join(' → '),
  empty: '저장한 이어 듣기 프리셋이 없어요. 다른 기기에서 내보낸 파일을 불러올 수 있어요.',
  note: '목록과 조합의 재생 순서, 멜로디 스타일, 마디별 악기·볼륨·반주 패턴을 함께 저장해요. 곡과 재생 구간은 포함하지 않아요.',
}

const fileTypes = {
  options: optionsFile,
  bars: barsFile,
  pairs: pairsFile,
  playlists: playlistsFile,
  sequences: sequencesFile,
}

export function PresetFiles({ presets, setPresets, toast, close, kind = 'options' }) {
  const config = fileTypes[kind]
  const input = useRef()
  const [file, setFile] = useState(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [omitted, setOmitted] = useState(new Set())
  const rows = useMemo(
    () =>
      file
        ? planPresetImport(presets ?? [], file.list, config.same)
        : (presets ?? []).map((preset) => ({ original: preset.name, preset, duplicate: false })),
    [presets, file, config],
  )
  const available = rows.filter((row) => !row.duplicate)
  const chosen = available.filter((row) => !omitted.has(row.original)).map((row) => row.preset)
  const duplicates = rows.length - available.length
  const renamed = available.filter((row) => row.original !== row.preset.name).length
  function toggle(name) {
    const next = new Set(omitted)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    setOmitted(next)
  }
  function reset() {
    setFile(null)
    setOmitted(new Set())
    setError('')
  }
  async function load(e) {
    const selected = e.target.files?.[0]
    e.target.value = ''
    if (!selected) return
    reset()
    setReading(true)
    try {
      if (selected.size > 16 * 1024 * 1024) throw new Error('16MB 이하의 프리셋 파일을 선택하세요.')
      const list = config.decode(await selected.text())
      setFile({ name: selected.name, list })
    } catch (err) {
      setError(err instanceof DOMException ? '파일을 열 수 없어요. 다시 선택하세요.' : err.message)
    } finally {
      setReading(false)
    }
  }
  function transfer() {
    if (!chosen.length || reading || !presets) return
    if (!file) {
      try {
        download(config.encode(chosen), 'application/json;charset=utf-8', config.filename)
        close()
        toast(chosen.length + '개 프리셋의 다운로드를 시작했어요.')
      } catch {
        setError('프리셋 파일을 만들 수 없어요. 다시 시도하세요.')
      }
      return
    }
    // Recheck against the latest library before a single atomic write.
    const latest = config.read()
    if (!latest) {
      setError('프리셋을 읽을 수 없어요. 브라우저 저장 설정을 확인하세요.')
      return
    }
    if (JSON.stringify(latest) !== JSON.stringify(presets)) {
      setPresets(latest)
      setError('다른 창에서 프리셋이 바뀌었어요. 추가할 목록을 다시 확인하세요.')
      return
    }
    const next = [...chosen, ...latest]
    try {
      localStorage.setItem(config.key, JSON.stringify(next))
    } catch {
      setError('저장하지 못했어요. 브라우저의 저장 권한과 여유 공간을 확인하세요.')
      return
    }
    setPresets(next)
    close()
    toast(config.destination + '에 ' + chosen.length + '개를 추가했어요.')
  }
  return (
    <div className="presetFiles">
      <div className="fileSource">
        <FileJson />
        <div>
          <strong>{file ? file.name : '다른 기기에서 가져오기'}</strong>
          <small>{file ? '프리셋 ' + rows.length + '개 · 기존 항목은 유지돼요.' : config.prompt}</small>
        </div>
        <input
          hidden
          type="file"
          ref={input}
          accept=".json,application/json"
          aria-label="프리셋 JSON 파일"
          onChange={load}
        />
        <button
          type="button"
          className="outline"
          onClick={() => input.current.click()}
          disabled={reading || !presets}
        >
          <Upload />
          {reading ? '읽는 중…' : file ? '다른 파일' : '파일 불러오기'}
        </button>
      </div>
      {(error || !presets) && (
        <p className="fileError" role="alert">
          {error || '이 브라우저에서 프리셋을 읽을 수 없어요.'}
        </p>
      )}
      {presets && (
        <>
          <div className="fileSelection">
            <strong>{file ? '추가할 프리셋' : '내보낼 프리셋'}</strong>
            <span role="status">
              {chosen.length} / {rows.length}개
            </span>
            {!!available.length && (
              <button
                type="button"
                onClick={() =>
                  setOmitted(
                    chosen.length === available.length
                      ? new Set(available.map((row) => row.original))
                      : new Set(),
                  )
                }
              >
                {chosen.length === available.length ? '전체 해제' : '전체 선택'}
              </button>
            )}
          </div>
          {rows.length ? (
            <div className="fileRows" key={file?.name}>
              {rows.map(({ preset, original, duplicate }) => (
                <label className="row" key={original}>
                  <input
                    type="checkbox"
                    disabled={duplicate}
                    checked={!duplicate && !omitted.has(original)}
                    onChange={() => toggle(original)}
                    aria-label={preset.name + ' 선택'}
                  />
                  <span>
                    <strong>{preset.name}</strong>
                    <small>{config.summary(preset)}</small>
                  </span>
                  {duplicate ? (
                    <em>이미 저장됨</em>
                  ) : (
                    preset.name !== original && <em title={original}>이름 변경</em>
                  )}
                </label>
              ))}
            </div>
          ) : (
            <p className="emptyFiles">{config.empty}</p>
          )}
          <p className="fileNote">
            {file
              ? duplicates === rows.length
                ? '모두 저장된 프리셋이에요.'
                : (duplicates ? '같은 프리셋 ' + duplicates + '개는 건너뛰어요. ' : '') +
                  (renamed
                    ? '이름이 겹치는 프리셋은 번호를 붙여 추가해요.'
                    : '선택한 프리셋만 이 브라우저에 추가해요.')
              : config.note}
          </p>
        </>
      )}
      <div className="fileActions">
        <button type="button" className="outline" onClick={file ? reset : close}>
          취소
        </button>
        <button
          type="button"
          className="primary"
          disabled={reading || !chosen.length || !presets}
          onClick={transfer}
        >
          {file ? <Upload /> : <Download />}
          {file ? '선택 항목 추가' : '내보내기'}
        </button>
      </div>
    </div>
  )
}
