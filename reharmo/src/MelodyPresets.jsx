import React, { useMemo, useState } from 'react'
import { Headphones, ListMusic, Layers } from 'lucide-react'
import { lengthOf } from './harmony'
import { barNumbers } from './barClipboard'
import { readBarPresets } from './barPresets'
import { PairOrder, pairLibrary, suggestPair } from './PairOrder'
import { PairLibrary, SavePair } from './PairPresets'
import { MelodyPlayer } from './MelodyPlayer'
import { pairedTakes } from './pairedTakes'
import { CompareOrder } from './CompareOrder'
import { melodyStyles, melodyTake } from './melodyPresets'

export function MelodyPresets({
  song,
  selected,
  listen,
  apply,
  close,
  pairedOnly = false,
  firstPreset,
}) {
  const count = Math.ceil(lengthOf(song.cs) / 4)
  const inRange = selected.filter((n) => n < count).sort((a, b) => a - b)
  const [start, setStart] = useState(inRange.length ? Math.min(...inRange) : 0)
  const [end, setEnd] = useState(inRange.length ? Math.max(...inRange) : count - 1)
  const [mode, setMode] = useState(pairedOnly ? 'pairs' : 'single')
  const [presets] = useState(() => pairLibrary(readBarPresets() ?? [], firstPreset))
  const [pairs, setPairs] = useState(() => {
    const a = suggestPair(presets, [])
    return [a, suggestPair(presets, [a])]
  })
  const [order, setOrder] = useState([])
  const [draft, setDraft] = useState(null)
  const [notice, setNotice] = useState('')
  function showPairs(message = '') {
    setDraft(null)
    setNotice(message)
    setFailed(false)
    setMode('pairs')
  }
  function savePair(pair) {
    setDraft(pair)
    setMode('savePair')
  }
  const [failed, setFailed] = useState(false)
  const library = [
    'library',
    'pairFiles',
    'savedQueue',
    'savedLoop',
    'playlistQueue',
    'playlistLoop',
  ].includes(mode)
  const combined = mode === 'paired'
  const playing = mode === 'auto' || combined || mode === 'savedLoop' || mode === 'playlistLoop'
  const [style, setStyle] = useState(melodyStyles[0])
  const [scattered, setScattered] = useState(
    end - start + 1 > inRange.length && inRange.length ? inRange : null,
  )
  const takes = useMemo(() => {
    if (library || (!playing && mode !== 'single')) return []
    if (combined) return pairedTakes(song, pairs, start, end, scattered)
    return (playing ? order : [style]).map((s) => melodyTake(song, s, start, end, scattered))
  }, [song, mode, order, style, start, end, scattered, pairs, library])
  if (selected.length && !inRange.length)
    return (
      <>
        <p>선택한 마디에 코드가 없어요. 코드가 있는 마디를 선택해 주세요.</p>
        <div className="fileActions">
          <button className="outline" type="button" onClick={close}>
            닫기
          </button>
        </div>
      </>
    )
  if (draft) return <SavePair pair={draft} back={showPairs} />
  const range = scattered
    ? barNumbers(scattered)
    : (start === end ? start + 1 : start + 1 + '~' + (end + 1)) + '마디'
  return (
    <div className={'arrLibrary melodyDialog' + (playing ? ' arrListen autoPlaying' : '')}>
      {!playing && mode !== 'pairFiles' && (
        <>
          {!pairedOnly && !library && (
            <div className="arrTabs" role="group" aria-label="멜로디 듣기 방식">
              <button type="button" aria-pressed={mode === 'single'} onClick={() => setMode('single')}>
                <Headphones />
                하나씩 듣기
              </button>
              <button type="button" aria-pressed={mode === 'queue'} onClick={() => setMode('queue')}>
                <ListMusic />
                자동 비교
              </button>
              <button type="button" aria-pressed={mode === 'pairs'} onClick={() => setMode('pairs')}>
                <Layers />
                조합 비교
              </button>
            </div>
          )}
          {mode === 'single' && (
            <div className="melStyles" role="group" aria-label="멜로디 스타일">
              {melodyStyles.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  aria-pressed={style === s}
                  aria-label={s.name}
                  onClick={() => setStyle(s)}
                >
                  <strong>{s.name}</strong>
                  <small>{s.hint}</small>
                </button>
              ))}
            </div>
          )}
          <div className="arrRange">
            {scattered ? (
              <strong>선택한 마디 · {barNumbers(scattered)}</strong>
            ) : (
              <>
                <label>
                  시작 마디
                  <select
                    aria-label="시작 마디"
                    value={start + 1}
                    onChange={(e) => {
                      const n = +e.target.value - 1
                      setStart(n)
                      setEnd(Math.max(end, n))
                    }}
                  >
                    {Array.from({ length: count }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {i + 1}마디
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  끝 마디
                  <select
                    aria-label="끝 마디"
                    value={end + 1}
                    onChange={(e) => setEnd(+e.target.value - 1)}
                  >
                    {Array.from({ length: count - start }, (_, i) => (
                      <option key={i} value={start + i + 1}>
                        {start + i + 1}마디
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setScattered(null)
                setStart(0)
                setEnd(count - 1)
              }}
            >
              전체 구간
            </button>
          </div>
        </>
      )}
      {library ? (
        <PairLibrary
          {...{ presets, song, start, end, scattered, range, listen, apply, close }}
          view={mode}
          setView={setMode}
          back={showPairs}
          add={(pair) => {
            setPairs([...pairs, pair])
            showPairs('‘' + pair.name + '’ 조합을 ' + (pairs.length + 1) + '번에 추가했어요.')
          }}
        />
      ) : mode === 'pairs' ? (
        <PairOrder
          {...{ presets, pairs, close, failed, scattered, savePair, notice }}
          setPairs={(next) => {
            setNotice('')
            setPairs(next)
          }}
          openLibrary={() => setMode('library')}
          openFiles={() => setMode('pairFiles')}
          start={() => {
            setFailed(false)
            setMode('paired')
          }}
        />
      ) : mode === 'queue' ? (
        <CompareOrder
          presets={melodyStyles}
          {...{ order, setOrder, failed }}
          describe={(s) => s.hint}
          back={() => setMode('single')}
          start={() => {
            setFailed(false)
            setMode('auto')
          }}
        />
      ) : (
        <MelodyPlayer
          key={[mode, style.id, start, end, !!scattered].join('-')}
          {...{ song, takes, listen, range, apply, close, savePair }}
          order={combined ? pairs : playing ? order : null}
          onStop={(failure, lastStyle) => {
            if (lastStyle) setStyle(combined ? lastStyle.style : lastStyle)
            setFailed(failure)
            setMode(combined ? 'pairs' : 'queue')
          }}
        />
      )}
    </div>
  )
}
