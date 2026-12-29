import React from 'react'
import { ArrowRight, ListMusic } from 'lucide-react'

function PresetTitle({ item, namedPairs }) {
  if (namedPairs)
    return (
      <>
        {item.playlist && <b className="playingList">{item.playlist.name}</b>}
        <strong>{item.name}</strong>
        <span>
          {item.style.name} + {item.preset.name}
        </span>
      </>
    )
  return (
    <>
      <strong>{item.style?.name ?? item.name}</strong>
      {item.preset && <span title={item.preset.name}>{item.preset.name}</span>}
    </>
  )
}

function playlistPosition({ number, total, position, length }) {
  return '목록 ' + number + '/' + total + ' · 조합 ' + position + '/' + length
}

export function CurrentPreset({ order, cycle, namedPairs = false }) {
  const current = order[cycle % order.length]
  const next = order[(cycle + 1) % order.length]
  return (
    <div className={namedPairs ? 'autoNow namedPairs' : 'autoNow'} aria-live="polite" aria-atomic="true">
      <div>
        <small>
          {current.playlist
            ? '재생 중'
            : '재생 중 · ' + ((cycle % order.length) + 1) + ' / ' + order.length}
        </small>
        {current.playlist && <small>{playlistPosition(current.playlist)}</small>}
        <PresetTitle item={current} namedPairs={namedPairs} />
      </div>
      <ArrowRight />
      <div>
        <small>
          {next.playlist?.position === 1 ? '다음 목록' : next.preset ? '다음 조합' : '다음 프리셋'}
        </small>
        {next.playlist && <small>{playlistPosition(next.playlist)}</small>}
        <PresetTitle item={next} namedPairs={namedPairs} />
      </div>
    </div>
  )
}

export function CompareOrder({
  presets,
  order,
  setOrder,
  describe,
  start,
  back,
  disabled,
  failed,
  playlists = false,
}) {
  const positions = new Map(order.map((item, i) => [item, i]))
  function toggle(preset) {
    setOrder(order.includes(preset) ? order.filter((item) => item !== preset) : [...order, preset])
  }
  return (
    <section className="autoSetup" aria-label="자동 비교 순서">
      <div className="row">
        <strong>
          {playlists
            ? '목록 ' +
              order.length +
              '개 · 조합 ' +
              order.reduce((n, item) => n + item.pairs.length, 0) +
              '개'
            : '비교 순서 · ' + order.length + '개'}
        </strong>
        <button type="button" onClick={() => setOrder(order.length === presets.length ? [] : presets)}>
          {order.length === presets.length ? '전체 해제' : '전체 선택'}
        </button>
      </div>
      <p>
        {playlists
          ? '듣고 싶은 순서대로 목록을 두 개 이상 고르세요. 한 목록의 조합을 모두 재생하면 다음 목록으로 넘어가요. 마지막에는 첫 목록부터 반복해요.'
          : '두 개 이상 고르세요. 선택한 순서대로 한 번씩 재생한 뒤 처음부터 반복해요.'}
      </p>
      <div className="autoList">
        {presets.map((p) => {
          const index = positions.get(p) ?? -1
          return (
            <label className="row" key={p.name}>
              <input
                type="checkbox"
                aria-label={p.name + (playlists ? ' 목록 선택' : ' 비교 선택')}
                checked={index >= 0}
                onChange={() => toggle(p)}
              />
              <span>{p.name}</span>
              <small>{describe(p)}</small>
              <b>{index >= 0 ? index + 1 : '–'}</b>
            </label>
          )
        })}
      </div>
      <div className="row">
        <button type="button" className="outline" onClick={back}>
          돌아가기
        </button>
        <button
          type="button"
          className="primary"
          disabled={order.length < 2 || disabled}
          onClick={start}
        >
          <ListMusic />
          자동 비교 시작
        </button>
      </div>
      {failed && (
        <p role="alert" className="arrWarning">
          오디오를 시작하지 못했어요. 브라우저 소리 설정을 확인하세요.
        </p>
      )}
    </section>
  )
}
