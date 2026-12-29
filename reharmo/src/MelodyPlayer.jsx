import React, { useState, useLayoutEffect, useRef } from 'react'
import { Play, Square, Check, Headphones, Bookmark } from 'lucide-react'
import { timed, title } from './harmony'
import { captureBar } from './barClipboard'
import { BarPreview } from './BarPreview'
import { CurrentPreset } from './CompareOrder'

export function MelodyPlayer({
  song,
  takes,
  takeAt = (i) => takes[i % takes.length],
  listen,
  order,
  onStop,
  range,
  close,
  apply,
  savePair,
  saved = false,
}) {
  const [cycle, setCycle] = useState(0)
  const progress = useRef(null)
  const take = takeAt(cycle)
  const tooMany = take.project.notes.length > 50000
  const [mode, setMode] = useState('')
  const [failure, setFailure] = useState(false)
  const [page, setPage] = useState(0)
  const session = useRef(null),
    cursor = useRef(null)
  const { from, end, generated } = take
  const paired = saved || !!order?.[0].preset
  const [bar, setBar] = useState(from / 4)
  const first = from + page * 16,
    last = Math.min(end, first + 16),
    span = last - first
  const chordList = timed(song.cs).filter((c) => c.t < last && c.t + c.d > first)
  const original = mode === 'original'
  const notes = (original ? song : take.project).notes.filter((n) => n.t + n.d > first && n.t < last)
  const low = notes.reduce((v, n) => Math.min(v, n.p), 60)
  const high = notes.reduce((v, n) => Math.max(v, n.p), 84)
  // A mounted player owns a single audition with a fixed range and playlist.
  useLayoutEffect(() => {
    if (order) play('auto')
    return () => session.current?.stop()
  }, [])
  function reset() {
    session.current = null
    setMode('')
    setBar(from / 4)
    setPage(0)
    cursor.current.style.left = '0%'
  }
  function play(which) {
    session.current?.stop()
    reset()
    if (which === mode) return
    setMode(which)
    setFailure(false)
    const rotating = which === 'auto'
    let playingBar = from / 4,
      current = 0,
      pass = 0
    try {
      session.current = listen(
        {
          project: which === 'original' ? song : take.project,
          from,
          end,
          rotation: rotating ? (i) => takeAt(i).project : undefined,
        },
        (position, index) => {
          if (rotating) {
            progress.current.value = (position - from) / (end - from)
            if (index !== pass) {
              pass = index
              setCycle(index)
            }
          }
          if (paired && playingBar !== Math.floor(position / 4)) {
            playingBar = Math.floor(position / 4)
            setBar(playingBar)
          }
          const next = Math.floor((position - from) / 16)
          if (current !== next) {
            setPage(next)
            current = next
          }
          cursor.current.style.left =
            ((position - from - next * 16) / Math.min(16, end - from - next * 16)) * 100 + '%'
        },
        rotating ? () => onStop(false) : reset,
        rotating,
      )
    } catch {
      reset()
      if (rotating) onStop(true)
      else setFailure(true)
    }
  }
  return (
    <>
      {order && (
        <>
          <CurrentPreset order={order} cycle={cycle} namedPairs={saved} />
          <progress ref={progress} max="1" value={0} aria-label="자동 비교 진행률" />
          <div className="melPass">
            <strong>{range}</strong>
            <span className="comparePass">{cycle + 1}회차</span>
            <span>{generated.length}개 음표</span>
          </div>
        </>
      )}
      <div className="melLine" aria-label={original ? '원곡 멜로디와 코드' : '생성한 멜로디와 코드'}>
        {chordList.map((c) => (
          <div
            className="melChord"
            key={c.t}
            style={{
              left: ((Math.max(first, c.t) - first) / span) * 100 + '%',
              width: ((Math.min(last, c.t + c.d) - Math.max(first, c.t)) / span) * 100 + '%',
            }}
          >
            {title(c)}
          </div>
        ))}
        <svg viewBox={'0 0 ' + span * 60 + ' 108'} preserveAspectRatio="none" aria-hidden="true">
          {notes.map((n, i) => (
            <rect
              key={i}
              x={(n.t - first) * 60}
              y={100 - ((n.p - low) * 96) / (high - low)}
              fill={original ? 'var(--tone)' : undefined}
              rx="2"
              width={n.d * 60}
              height="6"
            />
          ))}
        </svg>
        <i ref={cursor} hidden={!mode} />
      </div>
      {paired && (
        <BarPreview
          live={{
            clip: captureBar(original ? song : take.project, bar),
            applied: !original && generated.some((n) => Math.floor(n.t / 4) === bar),
            chord: chordList
              .filter((c) => c.t < (bar + 1) * 4 && c.t + c.d > bar * 4)
              .map(title)
              .join(' · '),
          }}
        />
      )}
      {order ? (
        <div className="liveActions">
          {paired && savePair && (
            <button
              type="button"
              className="outline saveLive"
              onClick={() => savePair(order[cycle % order.length])}
            >
              <Bookmark />
              현재 조합 저장
            </button>
          )}
          <button
            type="button"
            className="outline autoStop"
            onClick={() => onStop(false, order[cycle % order.length])}
          >
            <Square fill="currentColor" />
            자동 비교 정지
          </button>
        </div>
      ) : (
        <div className="row melPlay">
          {['new', 'original'].map((which) => {
            const active = mode === which
            const Icon = active ? Square : which === 'new' ? Play : Headphones
            return (
              <button
                type="button"
                className="outline"
                key={which}
                onClick={() => play(which)}
                aria-pressed={active}
              >
                <Icon />
                {which === 'new'
                  ? active
                    ? '미리 듣기 정지'
                    : saved
                      ? '조합 미리 듣기'
                      : '멜로디 미리 듣기'
                  : active
                    ? '원곡 정지'
                    : '원곡 듣기'}
              </button>
            )
          })}
          <span>{original ? '원곡' : generated.length + '개 음표'}</span>
        </div>
      )}
      {failure && <p role="alert">브라우저의 소리 설정을 확인하세요.</p>}
      <p role="status">
        {tooMany
          ? '음표가 50,000개를 넘어요. 구간을 줄여 주세요.'
          : paired
            ? range + '의 멜로디와 악기·볼륨·반주 패턴을 함께 적용해요. 한 번에 실행 취소할 수 있어요.'
            : range +
              '의 ' +
              (take.replaced ? '기존 멜로디를 교체해요.' : '코드에 맞춰 음표를 넣어요.') +
              ' 적용 후 피아노 롤에서 수정하거나 실행 취소할 수 있어요.'}
      </p>
      <div className="fileActions">
        <button type="button" className="outline" onClick={close}>
          취소
        </button>
        <button
          type="button"
          className="primary"
          disabled={tooMany}
          onClick={() => apply(take.project, paired)}
        >
          <Check />
          {paired
            ? order
              ? '현재 조합 적용'
              : '조합 적용'
            : order
              ? '현재 멜로디 적용'
              : '멜로디 적용'}
        </button>
      </div>
    </>
  )
}
