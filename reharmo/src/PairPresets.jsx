import React, { useMemo, useState } from 'react'
import { ArrowLeft, Bookmark, Plus, Trash2, FileJson, ListMusic, ListOrdered } from 'lucide-react'
import {
  pairName,
  playlistOrder,
  readPlaylists,
  readSequences,
  readPairPresets,
  restorePair,
  snapshotPair,
  updatePairPreset,
} from './pairPresets'
import { presetNameLimit } from './pastePresets'
import { describeList, PlaylistPresets } from './PlaylistPresets'
import { CompareOrder } from './CompareOrder'
import { pairedTakes, pairRotation } from './pairedTakes'
import { PresetFiles } from './PresetFiles'
import { MelodyPlayer } from './MelodyPlayer'
import { BarPreview } from './BarPreview'
import { allPasteFields } from './barClipboard'
import { presetClips } from './barPresets'

function PairSummary({ pair }) {
  return (
    <div className="pairSummary">
      <strong>{pair.style.name}</strong>
      <span>+</span>
      <strong>{pair.preset.name}</strong>
      <small>{pair.preset.bars.length}개 마디</small>
    </div>
  )
}

function ReadError({ back }) {
  return (
    <div className="arrLibrary">
      <p role="alert">조합 목록을 읽을 수 없어요. 브라우저 저장 설정을 확인하세요.</p>
      <button type="button" className="outline" onClick={() => back()}>
        돌아가기
      </button>
    </div>
  )
}

export function SavePair({ pair, back }) {
  const [list] = useState(readPairPresets)
  const [name, setName] = useState(pair.name ?? '')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const label = pairName(name)
  const clips = useMemo(() => presetClips(pair.preset.bars), [pair])
  if (!list) return <ReadError back={back} />
  const previous = list.find((row) => row.name === label)
  function save(e) {
    e.preventDefault()
    if (!label) return
    if (previous && !confirm) {
      setConfirm(true)
      return
    }
    try {
      updatePairPreset(previous, snapshotPair(label, pair))
      back('‘' + label + '’ 조합을 저장했어요.')
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <form className="arrLibrary pairSave" onSubmit={save}>
      <h3>조합 프리셋 저장</h3>
      <PairSummary pair={pair} />
      <BarPreview clips={clips} fields={allPasteFields} />
      <label>
        조합 프리셋 이름
        <input
          aria-label="조합 프리셋 이름"
          autoFocus
          required
          maxLength={presetNameLimit}
          value={name}
          placeholder="예) 밤 산책 후렴"
          onChange={(e) => {
            setName(e.target.value)
            setConfirm(false)
            setError('')
          }}
        />
      </label>
      {confirm ? (
        <p role="alert" className="arrWarning">
          ‘{label}’에 저장된 조합을 덮어쓸까요?
        </p>
      ) : (
        <p>
          이 브라우저에 스타일과 마디 설정을 저장해요. 다른 곡에서는 그 곡의 코드에 맞춰 멜로디를
          만들어요.
        </p>
      )}
      {error && (
        <p role="alert" className="arrWarning">
          {error}
        </p>
      )}
      <div className="fileActions">
        <button type="button" className="outline" onClick={() => (confirm ? setConfirm(false) : back())}>
          취소
        </button>
        <button type="submit" className="primary" disabled={!label}>
          <Bookmark />
          {confirm ? '덮어쓰기' : '저장'}
        </button>
      </div>
    </form>
  )
}

// A loaded snapshot takes precedence over same-named entries in the live library.
function withSnapshot(snapshot = [], items) {
  const names = new Set(snapshot.map((item) => item.name))
  return [...snapshot, ...(items ?? []).filter((item) => !names.has(item.name))]
}

function inSelectionOrder(items, names) {
  const byName = new Map(items.map((item) => [item.name, item]))
  return names.map((name) => byName.get(name)).filter(Boolean)
}

export function PairLibrary({
  presets,
  song,
  start,
  end,
  scattered,
  range,
  listen,
  apply,
  close,
  back,
  view,
  setView,
  add,
}) {
  const [list, setList] = useState(readPairPresets)
  const [selectedNames, setSelectedNames] = useState([])
  const [failed, setFailed] = useState(false)
  const [lists, setLists] = useState(readPlaylists)
  const [active, setActive] = useState(null)
  const [playlistNames, setPlaylistNames] = useState([])
  const [playlistOrigin, setPlaylistOrigin] = useState('library')
  const [sequences, setSequences] = useState(readSequences)
  const [activeSequence, setActiveSequence] = useState(null)
  const listChoices = useMemo(() => withSnapshot(activeSequence?.lists, lists), [activeSequence, lists])
  const selectedLists = useMemo(
    () => inSelectionOrder(listChoices, playlistNames),
    [listChoices, playlistNames],
  )
  function loadSequence(sequence) {
    setActiveSequence(sequence)
    setPlaylistNames(sequence?.lists.map((item) => item.name) ?? [])
    setFailed(false)
  }
  const playingLists = view === 'playlistLoop'
  const playing = playingLists || view === 'savedLoop'
  function loadPlaylist(playlist) {
    setActive(playlist)
    setSelectedNames(playlist?.pairs.map((p) => p.name) ?? [])
    setFailed(false)
  }
  const savedPairs = useMemo(
    () => withSnapshot(active?.pairs, list).map((row) => restorePair(row)),
    [list, active],
  )
  const order = useMemo(
    () => (playingLists ? playlistOrder(selectedLists) : inSelectionOrder(savedPairs, selectedNames)),
    [playingLists, selectedLists, savedPairs, selectedNames],
  )
  const takeAt = useMemo(
    () => (playing ? pairRotation(song, order, start, end, scattered) : null),
    [playing, song, order, start, end, scattered],
  )
  const [notice, setNotice] = useState('')
  const [name, setName] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const row = list?.find((item) => item.name === name) ?? list?.[0]
  const pair = useMemo(() => row && restorePair(row, presets), [row, presets])
  const takes = useMemo(
    () => view === 'library' && pair && pairedTakes(song, [pair], start, end, scattered),
    [song, pair, start, end, scattered, view],
  )
  if (!list) return <ReadError back={back} />
  const compareListsButton = (
    <button
      type="button"
      className="outline compareLists"
      onClick={() => {
        setFailed(false)
        setPlaylistOrigin(view)
        setView('playlistQueue')
      }}
    >
      <ListOrdered />
      여러 목록 이어 듣기
    </button>
  )
  function leavePlaylistQueue() {
    setFailed(false)
    setView(playlistOrigin)
  }
  if (view === 'playlistQueue')
    return (
      <div className="savedQueue">
        <PlaylistPresets
          key="sequences"
          multiple
          presets={sequences}
          setPresets={setSequences}
          active={activeSequence}
          load={loadSequence}
          order={selectedLists}
        >
          {scattered && <p>선택하지 않은 중간 마디는 원곡 그대로 연주해요.</p>}
          {listChoices.length >= 2 ? (
            <CompareOrder
              playlists
              presets={listChoices}
              order={selectedLists}
              setOrder={(next) => setPlaylistNames(next.map((item) => item.name))}
              describe={describeList}
              failed={failed}
              back={leavePlaylistQueue}
              start={() => {
                setFailed(false)
                setView('playlistLoop')
              }}
            />
          ) : (
            <>
              <p>
                {sequences?.length
                  ? '‘이어 듣기 불러오기’에서 저장한 프리셋을 선택하세요.'
                  : '‘이어 듣기 파일’에서 프리셋을 가져오거나 비교 목록을 두 개 이상 저장하세요.'}
              </p>
              <div className="fileActions">
                <button type="button" className="outline" onClick={leavePlaylistQueue}>
                  돌아가기
                </button>
              </div>
            </>
          )}
        </PlaylistPresets>
      </div>
    )
  if (view === 'savedQueue')
    return (
      <div className="savedQueue">
        <PlaylistPresets
          presets={lists}
          setPresets={setLists}
          active={active}
          load={loadPlaylist}
          order={order}
        >
          {compareListsButton}
          {!sequences?.length && lists?.length === 1 && (
            <p>목록을 하나 더 저장하면 여러 목록을 이어 들을 수 있어요.</p>
          )}
          {scattered && <p>선택하지 않은 중간 마디는 원곡 그대로 연주해요.</p>}
          {savedPairs.length >= 2 ? (
            <CompareOrder
              presets={savedPairs}
              order={order}
              setOrder={(next) => setSelectedNames(next.map((item) => item.name))}
              describe={(item) =>
                item.style.name + ' + ' + item.preset.name + ' · ' + item.preset.bars.length + '개 마디'
              }
              failed={failed}
              back={() => setView('library')}
              start={() => {
                setFailed(false)
                setView('savedLoop')
              }}
            />
          ) : (
            <>
              <p>
                {sequences?.length && !lists?.length
                  ? '‘여러 목록 이어 듣기’에서 저장한 프리셋을 불러오세요.'
                  : lists?.length
                    ? '‘목록 불러오기’에서 저장한 조합과 순서를 선택하세요.'
                    : '‘목록 파일’에서 다른 기기의 비교 목록을 가져오거나 조합을 두 개 이상 저장하세요.'}
              </p>
              <div className="fileActions">
                <button type="button" className="outline" onClick={() => setView('library')}>
                  돌아가기
                </button>
              </div>
            </>
          )}
        </PlaylistPresets>
      </div>
    )
  if (playing)
    return (
      <MelodyPlayer
        saved
        {...{ song, order, takeAt, listen, range, apply, close }}
        onStop={(failure, last) => {
          if (!playingLists && last) setName(last.name)
          setFailed(failure)
          setView(playingLists ? 'playlistQueue' : 'savedQueue')
        }}
      />
    )
  if (view === 'pairFiles')
    return (
      <section className="pairFiles" aria-label="조합 프리셋 파일">
        <h3>조합 프리셋 파일</h3>
        <PresetFiles
          kind="pairs"
          presets={list}
          setPresets={(next) => {
            setList(next)
            setName('')
          }}
          close={() => setView('library')}
          toast={setNotice}
        />
      </section>
    )
  function remove() {
    try {
      setList(updatePairPreset(row))
      if (!active?.pairs.some((p) => p.name === row.name))
        setSelectedNames((names) => names.filter((name) => name !== row.name))
      setConfirm(false)
      setName('')
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <section className="pairLibrary" aria-label="저장한 조합">
      <div className="row">
        <button type="button" onClick={() => back()}>
          <ArrowLeft />
          비교 목록
        </button>
        {!confirm && (
          <button
            type="button"
            className="outline"
            onClick={() => {
              setNotice('')
              setError('')
              setView('pairFiles')
            }}
          >
            <FileJson />
            조합 파일
          </button>
        )}
        {pair && !confirm && (
          <button type="button" onClick={() => add(pair)}>
            <Plus />
            비교에 추가
          </button>
        )}
      </div>
      {notice && (
        <p className="pairImportNotice" role="status">
          {notice}
        </p>
      )}
      {!confirm && (
        <div className="compareChoices">
          <button
            type="button"
            className="outline savedCompare"
            onClick={() => {
              setNotice('')
              setError('')
              setFailed(false)
              setView('savedQueue')
            }}
          >
            <ListMusic />
            여러 조합 자동 비교
          </button>
          {compareListsButton}
        </div>
      )}
      {!confirm && !lists?.length && !sequences?.length && list.length === 1 && (
        <p>조합을 하나 더 저장하거나 ‘여러 조합 자동 비교’에서 목록 파일을 불러오세요.</p>
      )}
      {!row ? (
        sequences?.length ? (
          <p>‘여러 목록 이어 듣기’에서 저장한 프리셋을 불러올 수 있어요.</p>
        ) : lists?.length ? (
          <p>‘여러 조합 자동 비교’에서 저장한 비교 목록을 불러올 수 있어요.</p>
        ) : (
          <p>
            비교 목록은 ‘여러 조합 자동 비교 → 목록 파일’에서, 이어 듣기 프리셋은 ‘여러 목록 이어 듣기 →
            이어 듣기 파일’에서 가져오세요.
          </p>
        )
      ) : (
        <>
          <div className="row arrChoice">
            <label>
              저장한 조합 프리셋
              <select
                aria-label="저장한 조합 프리셋"
                value={row.name}
                disabled={confirm}
                onChange={(e) => {
                  setName(e.target.value)
                  setNotice('')
                  setError('')
                }}
              >
                {list.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="outline"
              type="button"
              aria-label="조합 프리셋 삭제"
              title="조합 프리셋 삭제"
              disabled={confirm}
              onClick={() => {
                setNotice('')
                setConfirm(true)
              }}
            >
              <Trash2 />
            </button>
          </div>
          <PairSummary pair={pair} />
          {confirm ? (
            <>
              <p role="alert" className="arrWarning">
                ‘{row.name}’ 조합을 삭제할까요? 곡에 적용한 내용은 유지돼요.
              </p>
              <div className="fileActions">
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    setConfirm(false)
                    setError('')
                  }}
                >
                  취소
                </button>
                <button type="button" className="primary" onClick={remove}>
                  삭제
                </button>
              </div>
            </>
          ) : (
            <MelodyPlayer
              key={JSON.stringify([row.name, start, end, !!scattered])}
              {...{ song, takes, listen, range, close, apply }}
              saved
            />
          )}
        </>
      )}
      {error && (
        <p role="alert" className="arrWarning">
          {error}
        </p>
      )}
    </section>
  )
}
