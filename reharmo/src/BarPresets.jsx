import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileJson,
  Library,
  Save,
  Trash2,
  Play,
  Square,
  Headphones,
  Repeat2,
  ListMusic,
  Layers,
} from 'lucide-react'
import { allPasteFields, pastePlan, barNumbers, captureBar } from './barClipboard'
import {
  barPresetKey,
  readBarPresets,
  snapshotBars,
  presetClips,
  sameBars,
  presetAudition,
} from './barPresets'
import { cleanName, presetNameLimit } from './pastePresets'
import { timed, title } from './harmony'
import { BarPreview } from './BarPreview'
import { MelodyPresets } from './MelodyPresets'
import { pasteSummary } from './PasteOptions'
import { CompareOrder, CurrentPreset } from './CompareOrder'
import examples from './barExamples.json'
import { PresetFiles } from './PresetFiles'

const modes = [
  ['load', '불러오기', Library],
  ['save', '새로 저장', Save],
  ['pairs', '조합 비교', Layers],
  ['files', '파일', FileJson],
]

function QuickPresets({ presets, name, choose, original }) {
  const strip = useRef(null)
  const index = presets.findIndex((p) => p.name === name)
  useLayoutEffect(() => {
    const list = strip.current
    const item = list.children[index]
    if (!item) return
    function reveal() {
      if (item.offsetLeft < list.scrollLeft) list.scrollLeft = item.offsetLeft
      else if (item.offsetLeft + item.offsetWidth > list.scrollLeft + list.clientWidth)
        list.scrollLeft = item.offsetLeft + item.offsetWidth - list.clientWidth
    }
    reveal()
    const resize = new ResizeObserver(reveal)
    resize.observe(list)
    return () => resize.disconnect()
  }, [index])
  function step(direction) {
    choose(presets[(index + direction + presets.length) % presets.length].name)
  }
  return (
    <div className="quickPresets" role="group" aria-label="프리셋 바로 전환">
      <button type="button" aria-label="이전 프리셋" onClick={() => step(-1)}>
        <ChevronLeft />
      </button>
      <div ref={strip}>
        {presets.map((p) => (
          <button
            type="button"
            key={p.name}
            title={p.name + ' · ' + p.bars.length + '개 마디'}
            aria-pressed={!original && name === p.name}
            onClick={() => choose(p.name)}
          >
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      <button type="button" aria-label="다음 프리셋" onClick={() => step(1)}>
        <ChevronRight />
      </button>
    </div>
  )
}

function PresetAudition({
  song,
  targets,
  clips,
  fields,
  listen,
  compare,
  setSource,
  presets,
  name,
  choose,
  filter,
}) {
  const [live, setLive] = useState(null)
  const [failed, setFailed] = useState(false)
  const session = useRef(null)
  const progress = useRef(null)
  const looping = compare === 'preset' || compare === 'original'

  // The dialog remounts this transport only for a new interval or listening mode.
  useLayoutEffect(() => () => session.current?.stop(), [])
  useLayoutEffect(() => {
    if (looping) play(compare === 'original')
  }, [compare, name, filter])

  function finish() {
    session.current = null
    progress.current.value = 0
    setLive(null)
  }

  function play(original) {
    setFailed(false)
    if (!looping) {
      session.current?.stop()
      finish()
      if (live?.original === original) return
    }
    const take = presetAudition(song, targets, clips, fields, original)
    if (!take) return
    try {
      if (session.current) {
        session.current.switchTo(take.project, original)
        return
      }
      const { from, end } = take
      let project = take.project
      let position = from,
        index = 0,
        pass = 1
      const chords = timed(song.cs)
      let lastBar, lastChord
      const tick = (next) => {
        if (next < position) {
          index = 0
          pass++
          lastBar = null
        }
        position = next
        progress.current.value = (position - from) / (end - from)
        while (index < chords.length && chords[index].t + chords[index].d <= position) index++
        const bar = Math.floor(position / 4)
        if (lastBar === bar && lastChord === index) return
        lastBar = bar
        lastChord = index
        setLive({
          original,
          pass: looping ? pass : null,
          applied: !original && targets.includes(bar),
          clip: captureBar(project, bar),
          chord: chords[index] ? title(chords[index]) : '',
        })
      }
      const transport = listen(take, tick, finish, looping)
      session.current = {
        stop: transport.stop,
        switchTo(nextProject, nextOriginal) {
          transport.switchTo(nextProject, targets)
          project = nextProject
          original = nextOriginal
          lastBar = null
          tick(position)
        },
      }
    } catch {
      session.current?.stop()
      finish()
      setFailed(true)
    }
  }

  const gaps = targets.length > 0 && targets.at(-1) - targets[0] + 1 !== targets.length
  return (
    <>
      <div className="arrListen" role="group" aria-label="적용 전 비교 듣기">
        <div className="row">
          {[false, true].map((original) => {
            const active = live?.original === original
            const Icon = !looping && active ? Square : original ? Headphones : Play
            const text = original ? '원곡 듣기' : looping ? '프리셋 듣기' : '프리셋 미리 듣기'
            return (
              <button
                type="button"
                key={String(original)}
                aria-pressed={active}
                disabled={!targets.length}
                onClick={() => (looping ? setSource(original ? 'original' : 'preset') : play(original))}
              >
                <Icon fill={original && (looping || !active) ? 'none' : 'currentColor'} />
                {!looping && active ? (original ? '원곡 정지' : '미리 듣기 정지') : text}
              </button>
            )
          })}
          <button
            type="button"
            className="compareLoop"
            aria-pressed={looping}
            onClick={() => setSource(looping ? 'stopped' : 'preset')}
            title="같은 구간을 반복하면서 프리셋과 원곡을 비교해요"
          >
            {looping ? <Square fill="currentColor" /> : <Repeat2 />}
            {looping ? '반복 정지' : '반복 비교'}
          </button>
          {presets.length > 1 ? (
            <button
              type="button"
              className="autoButton"
              onClick={() => setSource('queue')}
              title="프리셋을 여러 개 선택해 반복할 때마다 자동 전환"
            >
              <ListMusic />
              자동 비교
            </button>
          ) : (
            <span>{song.bpm} BPM</span>
          )}
        </div>
        {looping && presets.length > 1 && (
          <QuickPresets {...{ presets, choose, name }} original={compare === 'original'} />
        )}
        <progress aria-label="미리 듣기 진행률" max="1" ref={progress} value={0} />
      </div>
      {failed && (
        <p role="alert" className="arrWarning">
          소리를 재생할 수 없어요. 브라우저 소리 설정을 확인하세요.
        </p>
      )}
      {gaps && <p className="arrGaps">선택하지 않은 중간 마디는 원래 설정으로 연주해요.</p>}
      <BarPreview clips={clips} fields={fields} live={live} />
    </>
  )
}

function AutoCompare({ presets, song, targets, fields, listen, playing, setSource, setChosen }) {
  const [order, setOrder] = useState([])
  const [live, setLive] = useState(null)
  const [failed, setFailed] = useState(false)
  const progress = useRef(null)
  // Range, order and paste fields stay fixed until the user stops comparison.
  useLayoutEffect(() => {
    if (!playing) return
    const chords = timed(song.cs)
    const takeAt = (cycle) => {
      const preset = order[cycle % order.length]
      const clips = presetClips(preset.bars.slice(0, targets.length))
      return presetAudition(song, targets, clips, fields)
    }
    const first = takeAt(0)
    let previous = -1,
      lastBar,
      lastChord,
      index = 0
    const tick = (position, cycle, project) => {
      progress.current.value = (position - first.from) / (first.end - first.from)
      if (previous !== cycle) {
        previous = cycle
        lastBar = null
        index = 0
        setChosen(order[cycle % order.length].name)
      }
      while (index < chords.length && chords[index].t + chords[index].d <= position) index++
      const bar = Math.floor(position / 4)
      if (bar === lastBar && index === lastChord) return
      lastBar = bar
      lastChord = index
      setLive({
        pass: cycle + 1,
        applied: targets.includes(bar),
        clip: captureBar(project, bar),
        chord: chords[index] ? title(chords[index]) : '',
      })
    }
    try {
      const session = listen(
        { ...first, rotation: (i) => takeAt(i).project },
        tick,
        () => setSource('queue'),
        true,
      )
      return session.stop
    } catch {
      setFailed(true)
      setSource('queue')
    }
  }, [playing])

  if (playing) {
    const pass = live?.pass ?? 1
    const current = order[(pass - 1) % order.length]
    return (
      <div className="arrListen autoPlaying">
        <CurrentPreset order={order} cycle={pass - 1} />
        <progress ref={progress} max="1" value={0} aria-label="자동 비교 진행률" />
        <BarPreview clips={presetClips(current.bars.slice(0, 1))} fields={fields} live={live} />
        <button type="button" className="outline autoStop" onClick={() => setSource('queue')}>
          <Square fill="currentColor" />
          자동 비교 정지
        </button>
      </div>
    )
  }
  return (
    <CompareOrder
      {...{ presets, order, setOrder, failed }}
      describe={(p) => p.bars.length + '개 마디'}
      disabled={!targets.length}
      back={() => setSource('stopped')}
      start={() => {
        setLive(null)
        setChosen(order[0].name)
        setFailed(false)
        setSource('auto')
      }}
    />
  )
}

function BarSelect({ label, value, min = 0, count, onChange }) {
  return (
    <label>
      {label}
      <select aria-label={label} value={value + 1} onChange={(e) => onChange(+e.target.value - 1)}>
        {Array.from({ length: count - min }, (_, i) => (
          <option key={i} value={min + i + 1}>
            {min + i + 1}마디
          </option>
        ))}
      </select>
    </label>
  )
}

export function BarPresets({ song, selected, count, options, apply, applyTake, listen, close, toast }) {
  const [presets, setPresets] = useState(readBarPresets)
  const [pairRange, setPairRange] = useState(null)
  const [mode, setMode] = useState(presets?.length ? 'load' : 'save')
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState('')
  const [filter, setFilter] = useState('')
  const [start, setStart] = useState(selected[0] ?? 0)
  const [end, setEnd] = useState(null)
  const [compare, setCompare] = useState(null)
  const looping = compare === 'preset' || compare === 'original'
  const auto = compare === 'queue' || compare === 'auto'
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const saving = mode === 'save'
  const label = cleanName(name)
  const previous = presets?.find((p) => p.name === label)
  const [demo, setDemo] = useState(false)
  const items = demo ? examples.presets : presets
  const current = items?.find((p) => p.name === chosen) ?? items?.[0]
  const option = options?.find((p) => p.name === filter)
  const fields = option ? new Set(option.fields) : allPasteFields
  const fixed = selected.length > 1
  const minEnd = start + (saving || compare ? 1 : (current?.bars.length ?? 1)) - 1
  const last = end ?? minEnd
  const range = useMemo(
    () =>
      fixed
        ? [...selected].sort((a, b) => a - b)
        : Array.from({ length: last - start + 1 }, (_, i) => start + i),
    [fixed, selected, start, last],
  )
  const bars = useMemo(
    () => (saving ? snapshotBars(song, range) : current?.bars),
    [saving, song, range, current],
  )
  const cropped = !!compare && bars?.length > range.length
  const clips = useMemo(
    () => (bars ? presetClips(cropped ? bars.slice(0, range.length) : bars) : []),
    [bars, cropped, range.length],
  )
  const plan = pastePlan(clips, range, count)
  const identical = saving && previous && sameBars(previous, { bars })
  const invalidName = /[\u0000-\u001f\u007f]/.test(label) || label.length > presetNameLimit

  function setSource(source) {
    if (demo && source === 'stopped') {
      switchTo(presets.length ? 'load' : 'save')
      return
    }
    if (!fixed && !compare) setEnd(Math.min(last, count - 1))
    setCompare(source)
  }
  function choose(value) {
    setChosen(value)
    if (looping) setCompare('preset')
    else {
      setCompare(null)
      setEnd(null)
    }
  }
  function switchTo(next) {
    if (next === 'pairs') {
      const hasRange = (mode === 'load' && current) || end != null || start !== (selected[0] ?? 0)
      setPairRange(hasRange ? range : selected)
    }
    if (demo) setChosen('')
    setDemo(false)
    setCompare(null)
    setMode(next)
    setError('')
    setConfirm('')
    setEnd(null)
  }
  function commit(e) {
    e.preventDefault()
    if (compare === 'queue' || !presets || (!saving && !current)) return
    if (!saving && !confirm) {
      if (plan.error || !plan.targets.length) return
      close()
      apply(clips, plan.targets, fields, current.name)
      return
    }
    if (saving && (!label || invalidName || identical)) return
    const latest = readBarPresets()
    if (!latest) {
      setError('마디 프리셋을 읽을 수 없어요. 브라우저 저장 설정을 확인하세요.')
      return
    }
    if (JSON.stringify(latest) !== JSON.stringify(presets)) {
      setPresets(latest)
      switchTo(mode)
      setError('다른 창에서 마디 프리셋이 바뀌었어요. 목록을 다시 확인하세요.')
      return
    }
    if (previous && saving && !confirm) {
      setConfirm('replace')
      return
    }
    const removed = saving ? label : current.name
    const next = latest.filter((p) => p.name !== removed)
    if (saving) next.unshift({ name: label, bars })
    try {
      localStorage.setItem(barPresetKey, JSON.stringify(next))
    } catch {
      setError('저장하지 못했어요. 브라우저의 저장 권한과 여유 공간을 확인하세요.')
      return
    }
    close()
    toast(
      saving
        ? '‘' + label + '’에 ' + bars.length + '개 마디의 설정을 저장했어요.'
        : '마디 프리셋을 삭제했어요.',
    )
  }

  if (!presets) return <p role="alert">마디 프리셋을 읽을 수 없어요. 브라우저 저장 설정을 확인하세요.</p>
  return (
    <div className="arrLibrary">
      <div className="arrTabs barTabs" role="group" aria-label="마디 프리셋 관리">
        {modes.map(([id, text, Icon]) => (
          <button
            type="button"
            key={id}
            aria-pressed={mode === id}
            onClick={() => {
              if (id !== mode || demo) switchTo(id)
            }}
          >
            <Icon />
            {text}
          </button>
        ))}
      </div>
      {presets.length < 2 && mode !== 'pairs' && mode !== 'files' && !auto && !confirm && !looping && (
        <button
          type="button"
          className="outline autoDemo"
          onClick={() => {
            switchTo('load')
            setDemo(true)
            setChosen(examples.presets[0].name)
            setEnd(Math.min(start + 1, count - 1))
            setCompare('queue')
          }}
        >
          <ListMusic />
          예제 3개로 자동 비교
        </button>
      )}
      {mode === 'pairs' ? (
        <MelodyPresets
          {...{ song, listen, close }}
          selected={pairRange}
          apply={applyTake}
          pairedOnly
          firstPreset={current}
        />
      ) : mode === 'files' ? (
        <PresetFiles kind="bars" {...{ presets, setPresets, close, toast }} />
      ) : !saving && !current ? (
        <p>저장한 마디 프리셋이 없어요. ‘새로 저장’에서 마디 설정을 저장하거나 ‘파일’에서 가져오세요.</p>
      ) : (
        <form onSubmit={commit}>
          <fieldset disabled={!!confirm || compare === 'auto'}>
            {saving ? (
              <label>
                마디 프리셋 이름
                <input
                  required
                  data-initial-focus
                  maxLength={presetNameLimit}
                  placeholder="예) 후렴 리듬"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            ) : (
              !auto && (
                <div className="row arrChoice">
                  <label>
                    저장한 마디 프리셋
                    <select
                      aria-label="저장한 마디 프리셋"
                      value={current.name}
                      onChange={(e) => choose(e.target.value)}
                    >
                      {presets.map((p) => (
                        <option value={p.name} key={p.name}>
                          {p.name} · {p.bars.length}개 마디
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    aria-label="마디 프리셋 삭제"
                    title="마디 프리셋 삭제"
                    className="outline"
                    onClick={() => {
                      if (looping) setCompare('stopped')
                      setConfirm('delete')
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              )
            )}
            <div className="arrRange">
              {fixed ? (
                <strong>
                  {saving ? '저장할 마디' : '적용할 마디'} · {barNumbers(range)}
                </strong>
              ) : (
                <>
                  <BarSelect
                    label="시작 마디"
                    value={start}
                    count={count}
                    onChange={(n) => {
                      setStart(n)
                      if (looping || auto) setEnd(Math.min(count - 1, n + last - start))
                      else {
                        setEnd(null)
                        setCompare(null)
                      }
                    }}
                  />
                  {minEnd < count && (
                    <BarSelect
                      label="끝 마디"
                      min={minEnd}
                      value={last}
                      count={count}
                      onChange={setEnd}
                    />
                  )}
                </>
              )}
              {!plan.error && (
                <b>
                  {plan.targets.length}개 마디
                  {!saving && !auto && plan.targets.length > clips.length ? '에 반복' : ''}
                </b>
              )}
            </div>
            {!saving && !!options?.length && (
              <label>
                적용 항목
                <select
                  value={option?.name ?? ''}
                  aria-label="적용 항목"
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">모든 파트와 항목</option>
                  <optgroup label="붙여넣기 옵션 프리셋">
                    {options.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
            )}
          </fieldset>
          {auto ? (
            <AutoCompare
              presets={items}
              {...{ song, fields, listen, setSource, setChosen }}
              targets={plan.targets}
              playing={compare === 'auto'}
            />
          ) : !saving && !confirm ? (
            <PresetAudition
              key={JSON.stringify([plan.targets, looping, looping ? null : [current.name, filter]])}
              targets={plan.targets}
              name={current.name}
              {...{ song, clips, fields, listen, compare, setSource, presets, choose, filter }}
            />
          ) : (
            <BarPreview
              key={saving ? range.join(',') : current.name}
              clips={clips}
              fields={saving ? allPasteFields : fields}
              sources={saving ? range : null}
            />
          )}
          {compare === 'queue' ? null : confirm ? (
            <p className="arrWarning" role="alert">
              {saving
                ? '‘' +
                  label +
                  '’에 저장된 ' +
                  previous.bars.length +
                  '개 마디 설정을 현재 설정으로 덮어쓸까요?'
                : '‘' + current.name + '’ 프리셋을 삭제할까요? 곡에 이미 적용한 설정은 유지돼요.'}
            </p>
          ) : plan.error ? (
            <p className="arrWarning" role="alert">
              {plan.error}
            </p>
          ) : (
            <p role="status">
              {saving
                ? invalidName
                  ? '이름은 특수 제어 문자 없이 40자 이내로 입력하세요.'
                  : identical
                    ? '이 이름으로 같은 마디 설정이 저장되어 있어요.'
                    : previous
                      ? '같은 이름의 프리셋이 있어요. 저장할 때 덮어쓸지 확인합니다.'
                      : '전체 기본값을 따르는 항목도 현재 악기, 볼륨, 반주 패턴 그대로 이 브라우저에 저장해요.'
                : (option ? pasteSummary(fields) + ' 항목만 적용해요. ' : '') +
                  (cropped
                    ? '프리셋의 앞 ' + clips.length + '개 마디만 재생하고 적용해요.'
                    : compare === 'auto'
                      ? '지금 재생 중인 프리셋을 선택한 구간에 적용할 수 있어요.'
                      : looping
                        ? '재생 중에 프리셋 이름을 누르면 같은 위치에서 소리가 바뀌어요.'
                        : '멜로디 음표와 코드 진행은 유지돼요. 한 번에 실행 취소할 수 있어요.')}
            </p>
          )}
          {error && (
            <p className="arrWarning" role="alert">
              {error}
            </p>
          )}
          {compare !== 'queue' && (
            <div className="fileActions">
              <button
                className="outline"
                type="button"
                onClick={
                  confirm
                    ? () => {
                        setConfirm('')
                        setError('')
                      }
                    : close
                }
              >
                취소
              </button>
              <button
                className="primary"
                type="submit"
                disabled={!confirm && (saving ? !label || invalidName || identical : !!plan.error)}
              >
                {confirm === 'delete' ? (
                  <>
                    <Trash2 />
                    삭제
                  </>
                ) : saving ? (
                  <>
                    <Save />
                    {confirm ? '덮어쓰기' : '저장'}
                  </>
                ) : (
                  <>
                    <Check />
                    {compare === 'auto' ? '현재 프리셋 적용' : '마디에 적용'}
                  </>
                )}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  )
}
