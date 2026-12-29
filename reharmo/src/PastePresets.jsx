import React, { useEffect, useState } from 'react'
import { Bookmark, Check, Plus, X, FileJson } from 'lucide-react'
import { Dialog } from './Dialog'
import {
  cleanName,
  makePreset,
  matchesPreset,
  presetKey,
  presetNameLimit,
  readPresets,
} from './pastePresets'

export function usePresetLibrary() {
  const [presets, setPresets] = useState(readPresets)
  useEffect(() => {
    function refresh(event) {
      if (event.key === presetKey || event.key === null) setPresets(readPresets())
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])

  return { presets, setPresets }
}

export function PresetFilesButton({ onClick }) {
  return (
    <button
      type="button"
      className="presetFilesButton"
      title="붙여넣기 프리셋 내보내기 및 불러오기"
      onClick={onClick}
    >
      <FileJson />
      프리셋 파일
    </button>
  )
}

export function PastePresets({ selected, onLoad, summary, toast, library }) {
  const { presets, setPresets, openFiles } = library
  const [action, setAction] = useState(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const existing = presets?.find((row) => row.name === cleanName(name))
  const duplicate = existing && matchesPreset(existing, selected)
  function close() {
    setAction(null)
    setName('')
    setError('')
  }
  function commit(e) {
    e.preventDefault()
    const removing = action.type === 'delete'
    const preset = removing ? action.preset : makePreset(name, selected)
    if (!preset) return
    const latest = readPresets()
    if (!latest) {
      setError('프리셋을 읽지 못했어요. 브라우저의 저장 설정을 확인하세요.')
      return
    }
    const previous = latest.find((row) => row.name === preset.name)
    if (previous && action.type === 'save') {
      setPresets(latest)
      if (!matchesPreset(previous, selected)) setAction({ type: 'replace', preset: previous })
      return
    }
    if (
      action.type !== 'save' &&
      (!previous || !matchesPreset(previous, new Set(action.preset.fields)))
    ) {
      setPresets(latest)
      close()
      toast('다른 창에서 프리셋이 변경됐어요. 목록을 확인하세요.')
      return
    }
    const next = latest.filter((row) => row.name !== preset.name)
    if (!removing) next.unshift(preset)
    try {
      localStorage.setItem(presetKey, JSON.stringify(next))
    } catch {
      setError('변경을 저장하지 못했어요. 브라우저의 저장 권한과 여유 공간을 확인하세요.')
      return
    }
    setPresets(next)
    close()
    toast(removing ? '프리셋을 삭제했어요.' : '붙여넣기 프리셋을 저장했어요.')
  }
  return (
    <>
      <div className="presetBar" role="group" aria-label="내 프리셋">
        <strong>
          <Bookmark />내 프리셋
        </strong>
        <div className="presetList">
          {presets === null ? (
            <span role="alert">이 브라우저에서 프리셋을 읽을 수 없어요.</span>
          ) : !presets.length ? (
            <span>자주 쓰는 선택 조합을 이름으로 저장하세요.</span>
          ) : (
            presets.map((row) => {
              const active = matchesPreset(row, selected)
              return (
                <div key={row.name} className={'presetChip' + (active ? ' active' : '')}>
                  <button
                    type="button"
                    aria-label={row.name + ' 불러오기'}
                    aria-pressed={active}
                    title={row.name + ' · ' + summary(new Set(row.fields))}
                    onClick={() => {
                      onLoad(new Set(row.fields))
                      toast('프리셋을 불러왔어요. 선택 항목을 확인하고 붙여넣으세요.')
                    }}
                  >
                    {active && <Check />}
                    <span>{row.name}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={row.name + ' 삭제'}
                    title="프리셋 삭제"
                    onClick={() => setAction({ type: 'delete', preset: row })}
                  >
                    <X />
                  </button>
                </div>
              )
            })
          )}
        </div>
        <PresetFilesButton onClick={openFiles} />
        <button
          type="button"
          className="savePreset"
          disabled={!selected.size || !presets}
          onClick={() => setAction({ type: 'save' })}
        >
          <Plus />
          프리셋 저장
        </button>
      </div>
      {action && (
        <Dialog
          title={
            { save: '붙여넣기 프리셋 저장', replace: '프리셋 덮어쓰기', delete: '프리셋 삭제' }[
              action.type
            ]
          }
          close={close}
        >
          <form className="presetForm" onSubmit={commit}>
            {action.type === 'save' ? (
              <>
                <label>
                  프리셋 이름
                  <input
                    required
                    data-initial-focus
                    maxLength={presetNameLimit}
                    placeholder="예) 베이스와 드럼 리듬"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value)
                      setError('')
                    }}
                  />
                </label>
                <p>체크한 항목만 이 브라우저에 저장해요. 실제 값은 복사한 마디에서 가져와요.</p>
                {existing && (
                  <p role="status">
                    {duplicate
                      ? '이 이름으로 같은 조합이 저장되어 있어요.'
                      : '같은 이름이 있어요. 저장을 누르면 두 조합을 비교할 수 있어요.'}
                  </p>
                )}
              </>
            ) : (
              <>
                <p>
                  <strong>‘{action.preset.name}’</strong>
                  {action.type === 'delete'
                    ? ' 프리셋을 삭제할까요? 현재 선택과 마디 설정은 유지돼요.'
                    : ' 프리셋을 현재 선택으로 덮어쓸까요?'}
                </p>
                <p className="presetDescription">
                  <b>저장된 선택</b> {summary(new Set(action.preset.fields))}
                </p>
              </>
            )}
            {action.type !== 'delete' && (
              <p className="presetDescription">
                <b>현재 선택</b> {summary(selected)}
              </p>
            )}
            {error && (
              <p className="presetError" role="alert">
                {error}
              </p>
            )}
            <div className="row">
              <button type="button" className="outline" onClick={close}>
                취소
              </button>
              <button
                type="submit"
                className="primary"
                disabled={action.type === 'save' && (!cleanName(name) || duplicate)}
              >
                {{ save: '저장', replace: '덮어쓰기', delete: '삭제' }[action.type]}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
