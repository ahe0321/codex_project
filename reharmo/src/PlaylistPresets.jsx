import React, { useState } from 'react'
import { Bookmark, FileJson, FolderOpen, Trash2 } from 'lucide-react'
import { pairName, restorePair, snapshotPair, updatePlaylist, updateSequence } from './pairPresets'
import { PresetFiles } from './PresetFiles'
import { presetNameLimit } from './pastePresets'

export function describeList(item) {
  return '조합 ' + item.pairs.length + '개 · ' + item.pairs.map((pair) => pair.name).join(' → ')
}

const playlist = {
  heading: '저장한 조합 자동 비교',
  fileKind: 'playlists',
  fileTitle: '자동 비교 목록 파일',
  title: '비교 목록',
  action: '목록',
  label: '목록',
  placeholder: '예) 후렴 편곡 후보',
  contents: '조합',
  originals: '개별 조합 프리셋',
  items: (entry) => entry.pairs,
  preview: (entry) => entry.pairs.map((row) => restorePair(row)),
  describe: (pair) =>
    pair.style.name + ' + ' + pair.preset.name + ' · ' + pair.preset.bars.length + '개 마디',
  snapshot: (name, order) => ({ name, pairs: order.map((pair) => snapshotPair(pair.name, pair)) }),
  update: updatePlaylist,
  saveHint: '조합 설정과 재생 순서를 이 브라우저에 저장해요. 다른 곡에서 구간을 새로 고를 수 있어요.',
}

const sequence = {
  heading: '여러 목록 이어 듣기',
  fileKind: 'sequences',
  fileTitle: '이어 듣기 프리셋 파일',
  title: '이어 듣기 프리셋',
  action: '이어 듣기',
  label: '프리셋',
  placeholder: '예) 후렴과 브리지 비교',
  contents: '목록',
  originals: '원래 비교 목록',
  items: (entry) => entry.lists,
  preview: (entry) => entry.lists,
  describe: describeList,
  snapshot: (name, order) => ({ name, lists: order }),
  update: updateSequence,
  saveHint:
    '목록과 그 안의 조합을 재생 순서대로 이 브라우저에 저장해요. 다른 곡의 코드와 템포에 맞춰 다시 들을 수 있어요.',
}

export function PlaylistPresets({
  multiple = false,
  presets,
  setPresets,
  active,
  load,
  order,
  children,
}) {
  const config = multiple ? sequence : playlist
  const [mode, setMode] = useState('')
  const [name, setName] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const saving = mode === 'save'
  const label = pairName(name)
  const selected = presets?.find((item) => item.name === label)
  const original = active && config.items(active)
  const edited =
    original &&
    (order.length !== original.length || order.some((item, i) => item.name !== original[i].name))

  function change(nextMode, nextName = '') {
    setMode(nextMode)
    setName(nextName)
    setConfirm(false)
    setError('')
    setNotice('')
  }

  function submit(event) {
    event.preventDefault()
    if (!label) return
    if (saving && selected && !confirm) {
      setConfirm(true)
      return
    }
    try {
      if (saving) {
        const next = config.update(selected, config.snapshot(label, order))
        setPresets(next)
        load(next[0])
      } else if (confirm) {
        setPresets(config.update(selected))
        if (active?.name === label) load(null)
      } else {
        load(selected)
      }
      change('')
      setNotice(
        saving
          ? config.label + '을 저장했어요.'
          : confirm
            ? '‘' + label + '’ ' + config.label + '을 삭제했어요.'
            : config.label + '을 불러왔어요.',
      )
    } catch (e) {
      setError(e.message)
    }
  }

  if (mode === 'files')
    return (
      <section className="playlistFiles" aria-label={config.fileTitle}>
        <h3>{config.fileTitle}</h3>
        {edited && (
          <p>
            저장한 {config.label}만 내보내요. 순서를 변경했다면 먼저 ‘{config.action} 저장’을 누르세요.
          </p>
        )}
        <PresetFiles
          kind={config.fileKind}
          presets={presets}
          setPresets={setPresets}
          close={() => change('')}
          toast={setNotice}
        />
      </section>
    )

  if (!mode)
    return (
      <>
        <div className={multiple ? 'playlistTools sequenceTools' : 'playlistTools'}>
          <h3>{config.heading}</h3>
          <button
            type="button"
            className="outline"
            disabled={!presets || order.length < 2}
            onClick={() => change('save', active?.name)}
          >
            <Bookmark />
            {config.action} 저장
          </button>
          <button
            type="button"
            className="outline"
            disabled={!presets?.length}
            onClick={() =>
              change('load', presets.find((item) => item.name === active?.name)?.name ?? presets[0].name)
            }
          >
            <FolderOpen />
            {config.action} 불러오기
          </button>
          <button type="button" className="outline" onClick={() => change('files')}>
            <FileJson />
            {config.action} 파일
          </button>
        </div>
        {!presets && (
          <p role="alert">{config.title}을 읽을 수 없어요. 브라우저 저장 설정을 확인하세요.</p>
        )}
        {notice && (
          <p className="playlistNotice" role="status">
            {notice}
          </p>
        )}
        {active && (
          <div className="playlistActive row">
            <span role="status">
              <strong>{active.name}</strong> {edited && '· 변경 사항 미저장'}
            </span>
            <button
              type="button"
              onClick={() => {
                load(null)
                setNotice('')
              }}
            >
              {config.label} 닫기
            </button>
          </div>
        )}
        {children}
      </>
    )

  const preview = saving ? order : config.preview(selected)
  return (
    <form className="playlistForm" onSubmit={submit}>
      <h3>
        {config.title} {saving ? '저장' : '불러오기'}
      </h3>
      {saving ? (
        <label>
          {config.title} 이름
          <input
            aria-label={config.title + ' 이름'}
            autoFocus
            maxLength={presetNameLimit}
            value={name}
            placeholder={config.placeholder}
            onChange={(e) => change(mode, e.target.value)}
          />
        </label>
      ) : (
        <div className="row arrChoice">
          <label>
            저장한 {config.title}
            <select
              value={name}
              disabled={confirm}
              aria-label={'저장한 ' + config.title}
              onChange={(e) => change(mode, e.target.value)}
            >
              {presets.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name} · {config.items(item).length}개
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="outline"
            disabled={confirm}
            aria-label={config.title + ' 삭제'}
            title={config.title + ' 삭제'}
            onClick={() => setConfirm(true)}
          >
            <Trash2 />
          </button>
        </div>
      )}
      <ol aria-label="목록 재생 순서">
        {preview.map((item) => (
          <li key={item.name}>
            <strong>{item.name}</strong>
            <small>{config.describe(item)}</small>
          </li>
        ))}
      </ol>
      {confirm ? (
        <p role="alert" className="arrWarning">
          {saving
            ? '‘' + label + '’에 저장된 ' + config.contents + '과 재생 순서를 덮어쓸까요?'
            : '‘' +
              label +
              '’ ' +
              config.label +
              '을 삭제할까요? ' +
              config.originals +
              '은 그대로 남아요.'}
        </p>
      ) : (
        <p>
          {saving
            ? config.saveHint
            : '저장한 순서로 ' +
              config.contents +
              '을 불러와요. 현재 곡과 선택한 구간은 그대로 유지돼요.'}
        </p>
      )}
      {error && (
        <p role="alert" className="arrWarning">
          {error}
        </p>
      )}
      <div className="fileActions">
        <button type="button" className="outline" onClick={() => change(confirm ? mode : '', name)}>
          취소
        </button>
        <button type="submit" className="primary" disabled={!label}>
          {saving
            ? confirm
              ? '덮어쓰기'
              : '저장'
            : confirm
              ? '삭제'
              : '이 ' + config.label + ' 불러오기'}
        </button>
      </div>
    </form>
  )
}
