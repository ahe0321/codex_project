import React, { useRef, useState, useLayoutEffect, useMemo } from 'react'
import {
  Play,
  Square,
  SkipBack,
  Scissors,
  FolderOpen,
  Library,
  Headphones,
  AudioLines,
  RotateCcw,
  Copy,
  ClipboardPaste,
  ListChecks,
  Repeat2,
  ArrowRight,
  X,
  Drum,
  Piano,
  Music2,
  FilePlus2,
  Check,
  Minus,
  Plus,
  ListMusic,
  Save,
  CircleHelp,
  Moon,
  Sun,
  Undo2,
  Redo2,
} from 'lucide-react'
import { chordPatterns, bassPatterns, patternExample } from './accompaniment'
import { parts, barSettings } from './bars'
import { DRUM, kits, grooves, drumsOf } from './drums'
import { barNumbers } from './barClipboard'
import { mixAt } from './mix'
import { groups, programs, trackNames } from './instruments'
import { PianoRoll } from './PianoRoll'
import { PasteOptions } from './PasteOptions'
import { PresetFilesButton } from './PastePresets'
import mascot from './mascot.webp'
import { names, role, title, roman, timed, fit, voicings, pc, lengthOf, roleName } from './harmony'
export function Num({ value, onChange, min, max, ...props }) {
  const [edit, set] = useState(null)
  return (
    <input
      type="number"
      {...props}
      min={min}
      max={max}
      value={edit ?? value}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.target.blur()
      }}
      onBlur={() => {
        if (edit !== null && edit !== '' && +edit !== value)
          onChange(Math.min(max, Math.max(min, Math.round(+edit))))
        set(null)
      }}
    />
  )
}
export function Select({ items, value, onChange, label, ...props }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} {...props}>
      {items.map((v, i) => (
        <option key={i} value={Array.isArray(v) ? v[0] : i}>
          {Array.isArray(v) ? v[1] : v}
        </option>
      ))}
    </select>
  )
}
const ink = ['#fa4587', '#20cacc', '#ff9b39', '#8c5ce4']
function Logo() {
  return (
    <h1 aria-label="리하모! 코드 진행 도우미">
      <svg className="logo" viewBox="0 0 265 120" aria-hidden="true">
        <defs>
          {ink.map((color, i) => (
            <linearGradient key={i} id={'paint' + i} x2="0" y2="1">
              <stop stopColor="#fff" />
              <stop offset=".38" stopColor={color} />
              <stop offset="1" stopColor={['#ee156f', '#0099df', '#ff6043', '#7635bf'][i]} />
            </linearGradient>
          ))}
        </defs>
        <g fontSize="23" fontWeight="900">
          <text x="3" y="63" fill="#ffba34">
            ✦
          </text>
          <text x="222" y="38" fill="#ff649e" transform="rotate(13 222 38)">
            ♫
          </text>
          <text x="30" y="113" fill="#23c7d0">
            ♪
          </text>
          <text x="231" y="96" fill="#ffc22f">
            ✦
          </text>
        </g>
        <g strokeLinejoin="round" textAnchor="middle">
          {[
            ['#332044', 14, 3],
            ['#332044', 13, 0],
            ['#fff', 9, 0],
            ['#412751', 3, 0],
          ].map(([stroke, w, y], j) => (
            <g
              key={j}
              transform={'translate(0 ' + y + ')'}
              stroke={stroke}
              strokeWidth={w}
              paintOrder="stroke"
            >
              {['리', '하', '모', '!'].map((t, i) => (
                <text
                  key={i}
                  fontFamily={i === 3 ? 'Pretendard' : 'Jua'}
                  fontWeight={i === 3 ? 1000 : 400}
                  x={[55, 120, 179, 218][i]}
                  y={[99, 100, 99, 94][i]}
                  fontSize={i === 3 ? 76 : 80}
                  fill={'url(#paint' + i + ')'}
                  transform={
                    ['rotate(-7 55 70)', 'rotate(2 120 70)', 'rotate(-3 179 70)', 'rotate(10 218 70)'][i]
                  }
                >
                  {t}
                </text>
              ))}
            </g>
          ))}
          <g transform="rotate(-3 122 23)" fontWeight="950" fontSize="21" letterSpacing="-.6">
            {[8, 5, 0].map((w) => (
              <text
                key={w}
                x="120"
                y="29"
                stroke={w === 8 ? '#332044' : 'white'}
                strokeWidth={w}
                fill="#362554"
              >
                <tspan fill="#ee3179">코드 진행</tspan> 도우미
              </text>
            ))}
          </g>
        </g>
      </svg>
    </h1>
  )
}
export function Header({
  s,
  editKey,
  commit,
  openSave,
  openList,
  undo,
  redo,
  canUndo,
  canRedo,
  help,
  dark,
  toggle,
}) {
  return (
    <header>
      <div className="wrap header">
        <Logo />
        <div className="headControls">
          <div className="row files">
            <button onClick={openSave} title="프레이즈 저장 (Ctrl+S)">
              <Save />
              프레이즈 저장
            </button>
            <button onClick={openList}>
              <ListMusic />
              프레이즈 목록
            </button>
            <button aria-label="도움말" title="도움말 (?)" onClick={help}>
              <CircleHelp />
            </button>
            <button aria-label={dark ? '라이트 모드' : '다크 모드'} onClick={toggle}>
              {dark ? <Sun /> : <Moon />}
            </button>
          </div>
          <div className="row settings">
            <label>
              키<Select label="키" value={s.key} items={names} onChange={(v) => editKey(+v)} />
            </label>
            <label>
              장조 · 단조
              <Select
                label="장조 · 단조"
                value={+s.minor}
                items={['장조 (메이저)', '단조 (마이너)']}
                onChange={(v) => commit({ ...s, minor: !!+v })}
              />
            </label>
            <label>
              템포 (BPM)
              <Num value={s.bpm} min={20} max={320} onChange={(bpm) => commit({ ...s, bpm })} />
            </label>
            <button aria-label="실행 취소" disabled={!canUndo} onClick={undo} title="실행 취소 (Ctrl+Z)">
              <Undo2 /> <span>실행 취소</span>
            </button>
            <button aria-label="다시 실행" disabled={!canRedo} onClick={redo} title="다시 실행 (Ctrl+Y)">
              <Redo2 /> <span>다시 실행</span>
            </button>
          </div>
        </div>
        <img src={mascot} className="mascot" alt="헤드폰을 쓴 리하모 마스코트" />
      </div>
    </header>
  )
}
const legend = {
  tone: '코드 구성음',
  tension: '텐션',
  brief: '짧은 불협화음',
  clash: '충돌',
  rest: '안정',
  move: '진행',
  pull: '긴장',
}
function RollNotes({ notes, cs, total }) {
  const low = notes.reduce((p, n) => Math.min(p, n.p), 128),
    high = notes.reduce((p, n) => Math.max(p, n.p), 0)
  const span = Math.max(high - low, 10)
  let idx = 0
  return notes.map((n, i) => {
    while (idx < cs.length && cs[idx].t + cs[idx].d <= n.t) idx++
    const chunks = []
    let t = n.t,
      j = idx
    while (t < n.t + n.d) {
      const c = cs[j++],
        end = Math.min(n.t + n.d, c ? c.t + c.d : Infinity)
      if (end <= t) break
      const kind = fit(n, c, end - t)
      chunks.push(
        <i
          key={i + '-' + j}
          title={names[pc(n.p)] + (Math.floor(n.p / 12) - 1) + ' · ' + (legend[kind] || '코드 없음')}
          className={'pitch ' + kind}
          style={{
            left: (t / total) * 100 + '%',
            width: ((end - t) / total) * 100 + '%',
            top: 51 + (((low + high) / 2 - n.p) / span) * 64 + '%',
          }}
        />,
      )
      t = end
    }
    return chunks
  })
}
function PatternStrip({ track, id }) {
  const notes = patternExample(track, id)
  const pitches = [...new Set(notes.map((n) => n.p))].sort((a, b) => b - a)
  const height = Math.min(5, 22 / Math.max(1, pitches.length) - 1)
  return (
    <svg viewBox="0 0 100 28" aria-hidden="true" className="patternStrip">
      {[25, 50, 75].map((x) => (
        <path key={x} d={'M' + x + ' 1v26'} stroke="currentColor" opacity=".17" />
      ))}
      {notes.map(({ p, t, d, v }, j) => (
        <rect
          key={j}
          x={t * 25}
          y={14 - height / 2 + ((pitches.indexOf(p) - (pitches.length - 1) / 2) * 22) / pitches.length}
          width={Math.max(1, d * 25 - 1.4)}
          height={height}
          rx="1.35"
          fill="currentColor"
          opacity={Math.min(1, v * 1.45)}
        />
      ))}
    </svg>
  )
}
function PatternControl({ track, id, playing, setPattern, listenPattern, solo, local, base }) {
  const part = parts[track - 1]
  const choices = track === 1 ? chordPatterns : bassPatterns
  const inherited = choices.find(([value]) => value === base[part])[1]
  const value = local ? (local[part] ?? '') : id
  const name = trackNames[track]
  const label = name + ' 패턴'
  const active = solo?.track === track
  const action = label + (active ? ' 정지' : ' 미리 듣기')
  return (
    <div className={'patternChannel part' + track}>
      <label className="row">
        {label}
        <select
          aria-label={label}
          title={id === 'off' ? '이 마디에서는 쉬어요.' : choices.find(([v]) => v === id)[2]}
          value={value}
          className={local ? (value ? 'customPattern' : 'inheritedPattern') : ''}
          onChange={(e) => setPattern(track, e.target.value)}
        >
          {local && <option value="">{inherited} · 기본</option>}
          {local && <option value="off">쉬기</option>}
          {choices.map(([value, text, hint]) => (
            <option key={value} value={value} title={hint}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={playing || id === 'off'}
        aria-label={action}
        title={
          id === 'off'
            ? '이 마디는 쉬어요.'
            : playing
              ? '재생을 멈추면 이 파트만 들을 수 있어요.'
              : action
        }
        aria-pressed={active}
        onClick={() => listenPattern(track)}
      >
        {active ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
      </button>
      <PatternStrip track={track} id={id} />
    </div>
  )
}
const DrumGrid = React.memo(function DrumGrid({ groove, step, position }) {
  const [previewStep, setPreviewStep] = useState(-1)
  React.useEffect(() => {
    if (!position) return
    const update = () => {
      const beat = position()
      setPreviewStep(beat >= 0 && beat < 4 ? Math.floor((beat * groove.steps) / 4) : -1)
    }
    update()
    const timer = setInterval(update, 20)
    return () => clearInterval(timer)
  }, [position, groove])
  const cells = useMemo(() => {
    const pitches = new Set(groove.hits.map((n) => n.p))
    const snare = pitches.has(39) ? '클랩' : pitches.has(37) && !pitches.has(38) ? '림샷' : '스네어'
    const lanes = [
      ['심벌', [42, 44, 46, 51, 53]],
      [snare, [37, 38, 39]],
      ['킥', [36]],
      ['탐', [41, 45]],
    ]
    return lanes
      .map(([label, keys]) => {
        const values = Array(groove.steps).fill(0)
        for (const { p, t, v } of groove.hits) {
          if (!keys.includes(p)) continue
          const i = Math.round((t * groove.steps) / 4)
          values[i] = Math.max(values[i], v)
        }
        return { label, values }
      })
      .filter(({ values }, i) => i !== 3 || values.some(Boolean))
  }, [groove])
  return (
    <div
      className="drumGrid"
      role="img"
      aria-label={groove.name + ' 리듬 표'}
      style={{ '--steps': groove.steps }}
    >
      {cells.map(({ label, values }, r) => (
        <div className={'drumLane lane' + r} key={r}>
          <span>{label}</span>
          {values.map((v, i) => (
            <i
              key={i}
              className={
                (i === (position ? previewStep : step) ? 'current ' : '') +
                (i % (groove.steps / 4) === 0 ? 'beat' : '')
              }
              style={{ '--strength': v ? v * 100 + '%' : '0%' }}
            />
          ))}
        </div>
      ))}
    </div>
  )
})
const barLabels = [...trackNames, '드럼']
function InstrumentSelect({ track, mix, setInstrument }) {
  const drum = track === DRUM
  const label = drum ? '드럼 키트' : trackNames[track] + ' 악기'
  const values = drum ? kits : programs
  const own = mix.row?.[track]?.program
  const inherited = mix.row != null && own == null
  const value = mix.ids[track]
  return (
    <select
      aria-label={label}
      title={values.get(value) + (inherited ? ' · 전체 기본' : '')}
      className={own != null ? 'customPattern' : ''}
      value={inherited ? '' : value}
      onChange={(e) => setInstrument(track, e.target.value === '' ? null : +e.target.value)}
    >
      {mix.row != null && <option value="">{values.get(mix.base[track])} · 기본</option>}
      {drum
        ? [...kits].map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))
        : groups.map(([category, items]) => (
            <optgroup key={category} label={category}>
              {items.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </optgroup>
          ))}
    </select>
  )
}
function Level({ track, mix, setVolume }) {
  const value = mix.volumes[track]
  const own = mix.row?.[track]?.volume != null
  const name = barLabels[track] + ' 볼륨'
  const percent = Math.round(value * 100) + '%'
  const reset = name + ' 기본값 복원'
  const drag = useRef(null)
  const end = () => {
    drag.current = null
  }
  return (
    <div className={'level' + (own ? ' customLevel' : '')}>
      <input
        type="range"
        min="0"
        max="1"
        step=".01"
        value={value}
        aria-label={name}
        aria-valuetext={percent}
        title={name + ' ' + percent}
        onPointerDown={() => {
          drag.current = false
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onBlur={end}
        onChange={(e) => {
          setVolume(track, +e.target.value, drag.current === true)
          if (drag.current != null) drag.current = true
        }}
      />
      {own ? (
        <button
          type="button"
          aria-label={reset}
          title={reset + ' (' + Math.round(mix.defaultVolumes[track] * 100) + '%)'}
          onClick={() => setVolume(track, null)}
        >
          {percent}
          <RotateCcw />
        </button>
      ) : (
        <span>{percent}</span>
      )}
    </div>
  )
}
function DrumRow({
  drums,
  setInstrument,
  playing,
  listenPattern,
  solo,
  mix,
  setVolume,
  cursor,
  local,
  base,
  setPattern,
  liveDrums,
}) {
  const off = drums.pattern === 'off'
  const active = solo?.track === DRUM
  const groove = grooves.get(playing ? liveDrums : active && off ? 'pop' : drums.pattern)
  const action = active ? '드럼 패턴 정지' : '드럼 패턴 미리 듣기'
  const step = playing && liveDrums !== 'off' ? Math.floor(((cursor % 4) * groove.steps) / 4) : -1
  return (
    <div className="drumRow" role="group" aria-label="드럼">
      <div className="drumKit">
        <label className="row">
          <Drum aria-hidden="true" />
          드럼 키트
          <InstrumentSelect track={DRUM} {...{ mix, setInstrument }} />
        </label>
        <Level track={DRUM} {...{ mix, setVolume }} />
      </div>
      <div className="patternChannel drumPattern">
        <label className="row">
          드럼 패턴
          <select
            aria-label="드럼 패턴"
            value={local ? (local.drums ?? '') : drums.pattern}
            className={local?.drums ? 'customPattern' : ''}
            onChange={(e) => setPattern(DRUM, e.target.value)}
          >
            {local && <option value="">{grooves.get(base.drums).name} · 기본</option>}
            {[...grooves].map(([id, { name }]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={playing || (off && !active)}
          aria-label={action}
          aria-pressed={active}
          title={
            off && !active
              ? '먼저 드럼 패턴을 선택하세요.'
              : playing
                ? '재생을 멈추면 드럼만 들을 수 있어요.'
                : action
          }
          onClick={() => listenPattern(DRUM)}
        >
          {active ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
      </div>
      <DrumGrid groove={groove} step={step} position={active ? solo.position : null} />
    </div>
  )
}

const BarPicker = React.memo(function BarPicker({
  count,
  bar,
  bars,
  mixes,
  current,
  chooseBar,
  resetBar,
  copyBar,
  pasteBar,
  batch,
  playBar,
  barPlaying,
}) {
  const { clipboard, selection, startSelection, selectAllBars, cancel } = batch
  const copiedBar = clipboard?.length === 1 ? clipboard[0].source : null
  const sequence = clipboard?.length > 1
  const destination = sequence ? new Set(batch.plan.targets) : null
  const canPaste = batch.plan.targets.length > 0 && batch.pasteFields.size > 0
  const repeating = batch.plan.repeating
  const focus = selection ? selection.anchor : bar
  const size = selection?.targets.size
  const list = useRef()
  useLayoutEffect(() => {
    const strip = list.current
    const el = strip.children[focus]
    if (!el) return
    const left = el.offsetLeft,
      right = left + el.offsetWidth
    if (left < strip.scrollLeft) strip.scrollLeft = left
    if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth
    if (sequence && !selection && batch.plan.targets.length) {
      const last = strip.children[batch.plan.targets.at(-1)]
      if (last) {
        const end = last.offsetLeft + last.offsetWidth
        if (end > strip.scrollLeft + strip.clientWidth)
          strip.scrollLeft = Math.min(left, end - strip.clientWidth)
      }
    }
  }, [focus, count, copiedBar, clipboard, !!selection])
  return (
    <div className="barPicker" role="group" aria-label="반주 적용 범위">
      {selection ? (
        <strong className="row">
          <ListChecks />
          여러 마디 선택
        </strong>
      ) : (
        <>
          <strong className="row">
            <ListMusic />
            마디별 설정
          </strong>
          <button
            type="button"
            className="baseChoice"
            aria-pressed={bar == null}
            onClick={() => chooseBar(null)}
            title="악기와 볼륨, 패턴의 전체 기본값"
          >
            전체 기본
          </button>
          <button
            type="button"
            className="multiChoice"
            onClick={startSelection}
            title="여러 마디의 설정을 복사하거나 붙여넣기"
          >
            <ListChecks />
            여러 마디 선택
          </button>
        </>
      )}
      <button
        type="button"
        className="barPresetButton"
        onClick={batch.openBarPresets}
        title="마디별 악기, 볼륨, 반주 패턴 저장 및 불러오기"
      >
        <Library />
        마디 프리셋
      </button>
      {!selection && bar == null && !clipboard && (
        <PresetFilesButton onClick={batch.presetLibrary.openFiles} />
      )}
      {!selection && bar != null && copiedBar != null && (
        <span className="copiedLabel">
          <Copy /> {copiedBar + 1}마디 복사됨
        </span>
      )}
      <div className="barList" ref={list}>
        {Array.from({ length: count }, (_, i) => {
          const row = bars?.[i]
          const marked = barLabels.map((_, j) => !!(mixes?.[i]?.[j] || row?.[parts[j - 1]]))
          const description = barLabels.filter((_, j) => marked[j]).join(' · ') || '전체 기본'
          return (
            <button
              type="button"
              key={i}
              aria-pressed={selection ? selection.targets.has(i) : bar === i}
              aria-label={i + 1 + '마디 반주'}
              title={i + 1 + '마디 · ' + description}
              className={current === i ? 'now' : ''}
              data-destination={destination?.has(i) || undefined}
              onClick={(e) => chooseBar(i, e)}
            >
              {i + 1}
              {marked.some(Boolean) && (
                <span className="barDots" aria-hidden="true">
                  {barLabels.map((k, j) => (
                    <i
                      key={k}
                      className={'dot' + j}
                      style={{ visibility: marked[j] ? 'visible' : 'hidden' }}
                    />
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {selection ? (
        <div className="barActions batchActions">
          <button type="button" onClick={selectAllBars} disabled={size === count}>
            전체 선택
          </button>
          <button type="button" onClick={startSelection} disabled={!size}>
            선택 해제
          </button>
          <button type="button" onClick={cancel} title="여러 마디 선택 취소 (Esc)">
            취소
          </button>
          <button
            type="button"
            className={clipboard ? 'copySelection' : 'copySelection primary'}
            disabled={!size}
            onClick={copyBar}
            aria-keyshortcuts="Control+c Meta+c"
            title="선택한 마디의 설정을 마디 번호순으로 복사 (Ctrl/⌘ + C)"
          >
            <Copy />
            선택 복사
          </button>
          {clipboard && (
            <button
              type="button"
              className={repeating ? 'primary repeatPaste' : 'primary'}
              aria-label={repeating ? '반복 붙여넣기' : '붙여넣기'}
              aria-keyshortcuts="Control+v Meta+v"
              disabled={!canPaste}
              onClick={pasteBar}
            >
              {repeating ? (
                <>
                  <Repeat2 />
                  반복 붙여넣기
                </>
              ) : (
                <>
                  <ClipboardPaste />
                  {canPaste && <span className="targetCount">{batch.plan.targets.length}개 마디에</span>}
                  붙여넣기
                </>
              )}
            </button>
          )}
        </div>
      ) : bar == null ? (
        <div className="barKey">
          {barLabels.map((name, j) => (
            <span key={name}>
              <i className={'dot' + j} />
              {name}
            </span>
          ))}
        </div>
      ) : (
        <div className="barActions">
          <button
            type="button"
            onClick={copyBar}
            title="이 마디의 악기, 볼륨, 패턴 복사 (Ctrl/⌘ + C)"
            aria-keyshortcuts="Control+c Meta+c"
          >
            <Copy />
            설정 복사
          </button>
          <button
            type="button"
            className="pasteBar"
            onClick={pasteBar}
            disabled={!canPaste}
            aria-label="붙여넣기"
            aria-keyshortcuts="Control+v Meta+v"
            title={
              sequence
                ? batch.plan.error ||
                  bar + 1 + '마디부터 ' + clipboard.length + '개 마디에 순서대로 붙여넣기 (Ctrl/⌘ + V)'
                : copiedBar == null
                  ? '먼저 마디 설정을 복사하세요.'
                  : copiedBar + 1 + '마디에서 복사한 설정을 ' + (bar + 1) + '마디에 적용 (Ctrl/⌘ + V)'
            }
          >
            <ClipboardPaste />
            {sequence && <span className="clipSource">{clipboard.length}개 마디</span>}
            {copiedBar != null && <span className="clipSource">{copiedBar + 1}마디에서</span>} 붙여넣기
          </button>
          <button type="button" onClick={playBar} aria-pressed={barPlaying}>
            {barPlaying ? <Square /> : <Play />}
            {barPlaying ? '마디 정지' : '마디 듣기'}
          </button>
          <button
            type="button"
            disabled={!bars?.[bar] && !mixes?.[bar]}
            onClick={resetBar}
            title="이 마디의 악기, 볼륨, 패턴을 전체 기본값으로 되돌리기"
          >
            <RotateCcw />
            마디 초기화
          </button>
        </div>
      )}
    </div>
  )
})
const SequencePreview = React.memo(function SequencePreview({
  clipboard,
  plan,
  clearClipboard,
  extendRange,
  barCount,
}) {
  const source = clipboard.map((clip) => clip.source)
  const { targets, repeating, cycles, remainder } = plan
  const first = targets[0]
  const last = targets.at(-1)
  const minimumEnd = first + source.length - 1
  const contiguous = targets.length > 0 && last - first + 1 === targets.length
  return (
    <div className="sequencePreview">
      <div className="sequenceInfo" role="status">
        <strong>
          <Copy />
          {barNumbers(source)} 복사됨
        </strong>
        {plan.error ? (
          <span className="rangeError">{plan.error}</span>
        ) : plan.targets.length ? (
          <strong className="destLabel">
            <ArrowRight />
            {barNumbers(targets)}에 {repeating ? '반복' : '붙여넣기'}
          </strong>
        ) : (
          <span>시작 마디를 누르세요. 끝 마디를 늘리면 설정이 반복돼요.</span>
        )}
      </div>
      {contiguous && minimumEnd < barCount - 1 && (
        <label className="repeatEnd">
          끝 마디
          <select
            aria-label="끝 마디"
            value={last + 1}
            onChange={(e) => extendRange(Number(e.target.value) - 1)}
          >
            {Array.from({ length: barCount - minimumEnd }, (_, i) => minimumEnd + i + 1).map((n) => (
              <option key={n} value={n}>
                {n}마디
              </option>
            ))}
          </select>
        </label>
      )}
      {repeating && (
        <strong className="repeatSummary">
          <Repeat2 />
          {cycles}회{remainder ? ' + ' + remainder + '마디' : ''}
        </strong>
      )}
      {targets.length > 0 && (
        <div className="sequencePairs" aria-label="원본 마디와 적용할 마디">
          {targets.map((target, i) => (
            <span key={target} className={i && i % source.length === 0 ? 'cycleStart' : ''}>
              {source[i % source.length] + 1} <ArrowRight /> <b>{target + 1}</b>
            </span>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-label="복사한 구간 지우기"
        title="복사한 설정만 지우기"
        onClick={clearClipboard}
      >
        <X />
      </button>
    </div>
  )
})
function SelectionPreview({ clipboard, selection, plan }) {
  const single = clipboard?.length === 1 ? clipboard[0] : null
  const sources = [...selection.targets].sort((a, b) => a - b)
  return (
    <div className="pastePreview">
      <div className="batchSummary">
        <strong className="row">
          <Copy />
          {single
            ? single.source + 1 + '마디에서 복사한 설정'
            : barNumbers(sources) || '복사할 마디를 선택하세요'}
        </strong>
        <span className="selectionCount" role="status">
          {selection.targets.size}개 선택
        </span>
        <span>
          {plan.repeating ? (
            '선택한 마디에만 번호순으로 반복해요. 실행 취소 한 번으로 모두 되돌릴 수 있어요.'
          ) : (
            <>
              {single
                ? '선택 복사를 누르면 복사해 둔 설정이 바뀌어요.'
                : '선택한 설정은 마디 번호순으로 복사돼요.'}{' '}
              Shift를 누른 채 클릭하면 구간을 선택해요.
            </>
          )}
        </span>
      </div>
      {single && <PasteTracks clipboard={single} />}
    </div>
  )
}
function PasteTracks({ clipboard }) {
  const [chord, bass, drums] = clipboard.patterns
  const patterns = [
    null,
    chordPatterns.find(([id]) => id === chord.id)?.[1] ?? '쉬기',
    bassPatterns.find(([id]) => id === bass.id)?.[1] ?? '쉬기',
    grooves.get(drums.id).name,
  ]
  return (
    <div className="pasteTracks">
      {clipboard.tracks.map(({ program, volume }, track) => (
        <div key={track}>
          <strong>
            <i className={'dot' + track} />
            {barLabels[track]}
          </strong>
          <span>{(track === DRUM ? kits : programs).get(program)}</span>
          <b>{Math.round(volume * 100)}%</b>
          {patterns[track] && <small>{patterns[track]}</small>}
        </div>
      ))}
    </div>
  )
}
const Mixer = React.memo(function Mixer({
  children,
  batch,
  local,
  base,
  bar,
  liveDrums,
  drums,
  cursor,
  patterns,
  setPattern,
  listenPattern,
  solo,
  playing,
  setInstrument,
  listenTrack,
  mix,
  setVolume,
}) {
  return (
    <div className="mixer" role="group" aria-label="파트별 악기와 볼륨">
      {children}
      {batch.clipboard?.length > 1 && <SequencePreview {...batch} />}
      {batch.clipboard && (
        <PasteOptions
          clipboard={batch.clipboard}
          pasteFields={batch.pasteFields}
          setPasteFields={batch.setPasteFields}
          toast={batch.toast}
          library={batch.presetLibrary}
        />
      )}
      {batch.selection ? (
        <SelectionPreview {...batch} />
      ) : (
        <>
          {trackNames.map((name, track) => (
            <div className="channel" key={name}>
              <label className="row">
                {name}
                <InstrumentSelect {...{ track, mix, setInstrument }} />
              </label>
              <button
                type="button"
                title={playing ? '정지 후 이 악기만 들어보세요' : name + ' 악기 미리 듣기'}
                aria-label={name + ' 악기 미리 듣기'}
                disabled={playing}
                onClick={() => listenTrack(track)}
              >
                <Headphones />
              </button>
              <Level {...{ track, mix, setVolume }} />
            </div>
          ))}
          <div className="patternRow" role="group" aria-label="반주 패턴">
            <div className="patternTitle row">
              <AudioLines />
              <strong>{local ? bar + 1 + '마디 패턴' : '전체 기본 패턴'}</strong>
              <span>{local ? '이 마디에만 적용' : '마디 번호를 눌러 설정·복사'}</span>
            </div>
            <PatternControl
              track={1}
              id={patterns.chord}
              {...{ playing, setPattern, listenPattern, solo, local, base }}
            />
            <PatternControl
              track={2}
              id={patterns.bass}
              {...{ playing, setPattern, listenPattern, solo, local, base }}
            />
          </div>
          <DrumRow
            {...{
              drums,
              playing,
              listenPattern,
              solo,
              mix,
              setInstrument,
              setVolume,
              cursor,
              local,
              base,
              setPattern,
              liveDrums,
            }}
          />
        </>
      )}
    </div>
  )
})
export function Stage({
  s,
  bar,
  chooseBar,
  resetBar,
  copyBar,
  pasteBar,
  batch,
  playBar,
  barPlaying,
  index,
  select,
  split,
  replaceAt,
  clock,
  seek,
  playing,
  play,
  stop,
  options,
  setOption,
  setVolume,
  setInstrument,
  listenTrack,
  setPattern,
  listenPattern,
  solo,
  open,
  importFile,
  total,
  previewing,
  editing,
  toggleEditor,
  openMelodyPresets,
  editNotes,
  blankMelody,
  addBar,
  auditionPitch,
  toast,
}) {
  const cursor = Math.min(total, React.useSyncExternalStore(clock.subscribe, clock.get))
  const current = playing ? Math.floor(cursor / 4) : null
  const mix = useMemo(() => {
    const defaults = mixAt(s)
    return {
      ...mixAt(s, bar),
      row: bar == null ? null : (s.barMix?.[bar] ?? {}),
      base: defaults.ids,
      defaultVolumes: defaults.volumes,
    }
  }, [s, bar])
  const base = barSettings(s, null)
  const patterns = barSettings(s, bar)
  const local = bar == null ? null : (s.barPatterns?.[bar] ?? {})
  const liveDrums = s.barPatterns?.[current]?.drums ?? base.drums
  const [zoom, setZoom] = useState(1),
    [drag, setDrag] = useState(false)
  const scroll = useRef(),
    area = useRef()
  const cs = useMemo(() => timed(s.cs), [s.cs]),
    c = cs[index]
  const voices = useMemo(() => voicings(s.cs, options.smooth), [s.cs, options.smooth])
  const plot = useMemo(() => <RollNotes notes={s.notes} cs={cs} total={total} />, [s.notes, cs, total])
  useLayoutEffect(() => {
    if (editing && !playing) return
    const el = scroll.current
    const x = ((playing ? cursor : bar != null ? bar * 4 : c.t) * area.current.offsetWidth) / total
    if (
      x < el.scrollLeft - 2 ||
      x >
        el.scrollLeft +
          el.clientWidth -
          (playing ? 5 : Math.min(el.clientWidth, (c.d * area.current.offsetWidth) / total))
    )
      el.scrollLeft = Math.max(0, x - 60)
  }, [index, bar, zoom, editing, playing, playing ? cursor : null, total, c.t, c.d])
  const scrub = (e) => {
    const box = area.current.getBoundingClientRect()
    seek(Math.max(0, Math.min(total - 0.05, ((e.clientX - box.left) / box.width) * total)))
  }
  const blocks = (
    <>
      <div className="blocks">
        {cs.map((a, i) => (
          <button
            className={
              'block ' +
              role(a, s) +
              (i === index ? ' selected' : '') +
              (playing && cursor >= a.t && cursor < a.t + a.d ? ' sounding' : '')
            }
            key={i}
            style={{ width: (a.d / total) * 100 + '%' }}
            aria-pressed={i === index}
            disabled={!!previewing}
            aria-label={i + 1 + '번 코드 ' + title(a)}
            title={
              title(a) +
              ' · ' +
              a.d +
              '박 · ' +
              roleName[role(a, s)] +
              ' · ' +
              voices[i].map((p) => names[pc(p)]).join(' ')
            }
            onClick={() => select(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              if (e.dataTransfer.types.includes('application/chord')) {
                e.preventDefault()
                replaceAt(i, e.dataTransfer.getData('application/chord'))
              }
            }}
          >
            <b>{title(a)}</b>
            <small>{roman(a, s)}</small>
          </button>
        ))}
      </div>
      <div className="cuts">
        {!previewing &&
          Array.from({ length: Math.ceil(c.d) - 1 }, (_, j) => (
            <button
              key={j}
              title={j + 1 + '박 뒤에서 분할'}
              aria-label={j + 1 + '박 뒤에서 분할'}
              style={{ left: ((c.t + j + 1) / total) * 100 + '%' }}
              onClick={() => split(j + 1)}
            >
              <Scissors />
            </button>
          ))}
      </div>
    </>
  )
  return (
    <section
      className={'stage' + (editing ? ' editing' : '') + (drag ? ' dragging' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (e.dataTransfer.files.length) importFile(e.dataTransfer.files[0])
      }}
    >
      <div className="wrap">
        <div className="row source">
          <button className="primary editMelody" onClick={toggleEditor}>
            {editing ? (
              <>
                <Check />
                편집 완료
              </>
            ) : (
              <>
                <Piano />
                멜로디 편집
              </>
            )}
          </button>
          <button
            className="outline"
            onClick={blankMelody}
            title="코드 진행을 유지하고 빈 피아노 롤에서 시작"
          >
            <FilePlus2 />새 멜로디
          </button>
          <button type="button" className="outline" onClick={openMelodyPresets}>
            <Music2 />
            멜로디 프리셋
          </button>
          <button className="outline" onClick={open} aria-label="멜로디 MIDI 열기">
            <FolderOpen />
            MIDI 열기
          </button>
          <span>
            {previewing ? (
              <b>미리 듣는 중 · {previewing}</b>
            ) : drag ? (
              '여기에 MIDI 파일을 놓으세요.'
            ) : s.edited ? (
              <>
                {s.file || '직접 입력'} · {s.notes.length}개 음표
              </>
            ) : s.file ? (
              <>
                <b>{s.file}</b> · {s.notes.length}개 음표
              </>
            ) : (
              '예시 멜로디를 편집하거나 MIDI 파일을 끌어다 놓으세요.'
            )}
          </span>
        </div>
        {editing ? (
          <PianoRoll
            {...{
              s,
              cs,
              total,
              zoom,
              cursor,
              scroll,
              area,
              editNotes,
              seek,
              stop,
              playing,
              previewing,
              addBar,
              auditionPitch,
              toast,
            }}
          >
            {blocks}
          </PianoRoll>
        ) : (
          <div className="scroll" ref={scroll}>
            <div
              className="sequence"
              ref={area}
              style={{
                width: zoom * 100 + '%',
                minWidth:
                  'max(' +
                  (total / 4) * 114 * zoom +
                  'px, ' +
                  (total / Math.min(2, ...cs.map((a) => a.d))) * Math.max(31, Math.min(44, 44 * zoom)) +
                  'px)',
              }}
            >
              <div className="grid">
                {Array.from({ length: Math.ceil(total / 4) }, (_, i) => (
                  <div
                    key={i}
                    className={
                      (batch.selection ? batch.selection.targets.has(i) : bar === i) ? 'barFocus' : ''
                    }
                  >
                    <button
                      type="button"
                      aria-label={i + 1 + '마디 선택'}
                      aria-pressed={batch.selection ? batch.selection.targets.has(i) : bar === i}
                      onClick={(e) => chooseBar(i, e)}
                    >
                      {i + 1}
                    </button>
                  </div>
                ))}
              </div>
              <div
                className="notes"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  scrub(e)
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e)
                }}
              >
                {plot}
              </div>
              {blocks}
              <div className="cursor" style={{ left: (cursor / total) * 100 + '%' }} />
            </div>
          </div>
        )}
        <div className="transport row">
          <div className="row buttons">
            <button className="primary" onClick={() => (playing ? stop() : play())}>
              {playing ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
              {playing ? '정지' : '재생'}
            </button>
            <button
              disabled={!cursor && !playing}
              title="처음으로 (Home)"
              aria-label="처음으로"
              onClick={() => {
                seek(0)
                scroll.current.scrollLeft = 0
              }}
            >
              <SkipBack fill="currentColor" />
            </button>
            <button className="outline" onClick={() => play(bar != null ? bar * 4 : c.t)}>
              선택한 곳부터
            </button>
          </div>
          <div className="row checks">
            {Object.entries({ loop: '반복', click: '메트로놈', smooth: '부드럽게 연결' }).map(
              ([k, label]) => (
                <label
                  className="row"
                  key={k}
                  title={k === 'smooth' ? '전위화음으로 음의 이동을 줄여요. MIDI에도 적용돼요.' : label}
                >
                  <input
                    type="checkbox"
                    checked={options[k]}
                    onChange={(e) => setOption(k, e.target.checked)}
                  />
                  {label}
                </label>
              ),
            )}
          </div>
          <div className="row zoom">
            <button aria-label="축소" disabled={zoom <= 0.5} onClick={() => setZoom(zoom - 0.25)}>
              <Minus />
            </button>
            <button aria-label="확대" disabled={zoom >= 5} onClick={() => setZoom(zoom + 0.25)}>
              <Plus />
            </button>
          </div>
        </div>
        <Mixer
          batch={batch}
          mix={mix}
          {...{ patterns, local, base, bar, liveDrums }}
          drums={{ ...drumsOf(s), pattern: patterns.drums }}
          cursor={cursor}
          {...{ setPattern, listenPattern, solo }}
          {...{ playing, setInstrument, listenTrack, setVolume }}
        >
          <BarPicker
            count={total / 4}
            bars={s.barPatterns}
            mixes={s.barMix}
            {...{ bar, current, chooseBar, resetBar, copyBar, pasteBar, batch, playBar, barPlaying }}
          />
        </Mixer>
        <div className="row legend">
          {[Object.entries(legend).slice(0, 4), Object.entries(legend).slice(4)].map((group, j) => (
            <div className="row" key={j}>
              {group.map(([k, label]) => (
                <span className="row" key={k}>
                  <i className={k} />
                  {label}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
