import React, { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { trackNames } from './instruments'
import { describe } from './PasteOptions'

const tracks = [...trackNames, '드럼']
export function BarPreview({ clips = [], fields, sources, live }) {
  const [page, setPage] = useState(0)
  const index = Math.min(page, clips.length - 1)
  const current = [live ? live.clip : clips[index]]
  return (
    <section className="arrPreview" aria-label="마디 설정 미리보기">
      <div className="row" aria-live="polite">
        {live ? (
          <>
            <strong>
              {live.clip.source + 1}마디 · {live.applied ? '프리셋' : '원곡'}
            </strong>
            {live.pass && <span className="comparePass">{live.pass}회차</span>}
            <b className="arrChord">{live.chord}</b>
          </>
        ) : (
          <>
            <strong>{sources ? sources[index] + 1 + '마디 설정' : '저장된 설정'}</strong>
            {clips.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label="이전 마디 설정"
                  disabled={!index}
                  onClick={() => setPage(index - 1)}
                >
                  <ChevronLeft />
                </button>
                <select
                  aria-label="미리 볼 마디"
                  value={index}
                  onChange={(e) => setPage(+e.target.value)}
                >
                  {clips.map((_, i) => (
                    <option key={i} value={i}>
                      {i + 1} / {clips.length}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="다음 마디 설정"
                  disabled={index === clips.length - 1}
                  onClick={() => setPage(index + 1)}
                >
                  <ChevronRight />
                </button>
              </>
            ) : (
              <span>1개 마디</span>
            )}
          </>
        )}
      </div>
      {tracks.map((name, track) => {
        function value(key) {
          return live || fields.has(track + '.' + key) ? describe(current, { track, key }) : '—'
        }
        return (
          <div className="arrTrack" key={name}>
            <strong>
              <i className={'dot' + track} />
              {name}
            </strong>
            <span>{value('program')}</span>
            <b>{value('volume')}</b>
            <small>{track ? value('pattern') : '—'}</small>
          </div>
        )
      })}
    </section>
  )
}
