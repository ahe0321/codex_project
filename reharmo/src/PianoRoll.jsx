import React, { useState, useRef, useMemo, useLayoutEffect } from 'react'
import { Pencil, Eraser, Hand, Trash2, ChevronUp, ChevronDown, Plus } from 'lucide-react'
import { pc, fit } from './harmony'
import { clamp, dragNote, pitch, snap, startOfCell, updateNotes } from './melody'
import './piano.css'

const rows = 21
const maxLow = 128 - rows
const isBlack = (p) => [1, 3, 6, 8, 10].includes(pc(p))
const tools = [
  ['draw', '그리기', Pencil],
  ['erase', '지우개', Eraser],
  ['pan', '이동', Hand],
]
function initialLow(notes) {
  if (!notes.length) return 56
  const lowest = notes.reduce((p, n) => Math.min(p, n.p), 127)
  const highest = notes.reduce((p, n) => Math.max(p, n.p), 0)
  const center = highest - lowest >= rows ? notes[0].p : (lowest + highest) / 2
  return clamp(Math.round(center) - 10, 0, maxLow)
}
const percent = (v) => v * 100 + '%'
const beats = (v) => Number(v.toFixed(3))
function appearance(n, cs) {
  let l = 0,
    r = cs.length
  while (l < r) {
    const mid = (l + r) >> 1
    if (cs[mid].t + cs[mid].d <= n.t) l = mid + 1
    else r = mid
  }
  const colors = []
  for (let t = n.t; t < n.t + n.d; l++) {
    const c = cs[l]
    const end = Math.min(c ? c.t + c.d : Infinity, n.t + n.d)
    if (end <= t) break
    const kind = fit(n, c, end - t)
    colors.push(
      'var(--note-' + kind + ') ' + percent((t - n.t) / n.d) + ' ' + percent((end - n.t) / n.d),
    )
    t = end
  }
  return 'linear-gradient(90deg,' + colors.join(',') + ')'
}

export function PianoRoll({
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
  children,
}) {
  const surface = useRef(),
    gesture = useRef(null)
  const [tool, setTool] = useState('draw'),
    [step, setStep] = useState(0.5)
  const [low, setLow] = useState(() => initialLow(s.notes))
  const [selection, choose] = useState(null),
    [draft, draw] = useState(null)
  const [hover, setHover] = useState(null)
  const high = low + rows - 1
  const hidden = useMemo(() => s.notes.filter((n) => n.p < low || n.p > high).length, [s.notes, low])
  const pitches = Array.from({ length: rows }, (_, i) => high - i)
  const selected = selection && s.notes.includes(selection) ? selection : null
  const current = draft?.note || selected
  const beatWidth = Math.max(36, 16 / step) * zoom
  const minWidth = Math.max(beatWidth, Math.min(32, 1 / Math.min(...cs.map((c) => c.d))) * 36) * total
  const canEdit = !previewing
  const revealEnd = useRef(false)
  useLayoutEffect(() => {
    if (revealEnd.current) {
      scroll.current.scrollLeft = scroll.current.scrollWidth
      revealEnd.current = false
    }
  }, [total])
  useLayoutEffect(() => {
    if (!s.notes.length) {
      scroll.current.scrollLeft = 0
      setLow(56)
      setTool('draw')
    } else if (s.notes.length > 1) {
      setLow(initialLow(s.notes))
    }
    setHover(null)
  }, [s.notes.length === 0])
  useLayoutEffect(() => {
    if (!selected) choose(null)
    gesture.current = null
    draw(null)
  }, [s.notes])
  function apply(before, after) {
    if (!canEdit) return
    const changed = updateNotes(s.notes, before, after)
    if (!changed) {
      toast('같은 높이의 음표가 겹쳐요. 위치나 길이를 바꿔 주세요.')
      return
    }
    if (changed.length > 50000) {
      toast('음표는 50,000개까지 입력할 수 있어요.')
      return
    }
    choose(after)
    editNotes(changed)
  }
  function key(e) {
    if (!canEdit || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape') {
      gesture.current = null
      draw(null)
      choose(null)
      e.preventDefault()
      return
    }
    if (!selected || gesture.current) return
    const n = selected
    let changed
    const dir = ['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 1
    if (e.key === 'Delete' || e.key === 'Backspace') changed = null
    else if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      changed = { ...n, p: clamp(n.p + dir, 0, 127) }
    } else if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      changed = e.shiftKey
        ? { ...n, d: clamp(snap(n.d, step) + step * dir, Math.min(step, total - n.t), total - n.t) }
        : { ...n, t: clamp(snap(n.t, step) + step * dir, 0, total - n.d) }
    } else return
    e.preventDefault()
    apply(n, changed)
    if (changed) {
      if (changed.p < low || changed.p > high) setLow(clamp(changed.p - 10, 0, maxLow))
      const parent = scroll.current
      const x = (changed.t / total) * area.current.offsetWidth
      if (x < parent.scrollLeft || x > parent.scrollLeft + parent.clientWidth - 32)
        parent.scrollLeft = Math.max(0, x - 48)
      if (changed.p !== n.p) auditionPitch(changed.p, changed.t)
    }
  }
  function coords(e) {
    const box = surface.current.getBoundingClientRect()
    const beat = ((e.clientX - box.left) * total) / box.width
    const p = clamp(high - Math.floor(((e.clientY - box.top) * rows) / box.height), low, high)
    return { beat, p }
  }
  function down(e) {
    if (!canEdit || !e.isPrimary || gesture.current || ![0, 2].includes(e.button)) return
    e.preventDefault()
    surface.current.focus({ preventScroll: true })
    const el = e.target.closest('[data-note]')
    const before = el ? s.notes[+el.dataset.note] : null
    if (e.button === 2 || tool === 'erase') {
      if (before) apply(before, null)
      return
    }
    if (playing) stop()
    setHover(null)
    surface.current.setPointerCapture(e.pointerId)
    const { beat, p } = coords(e)
    const mode =
      tool === 'pan' ? 'pan' : before ? (e.target.closest('.grip') ? 'resize' : 'move') : 'draw'
    const original = before ?? { t: startOfCell(beat, step, total), p, d: step, v: 0.82 }
    gesture.current = {
      mode,
      original,
      before,
      beat,
      row: p,
      x: e.clientX,
      y: e.clientY,
      low,
      scroll: scroll.current.scrollLeft,
      id: e.pointerId,
      note: original,
    }
    if (mode === 'pan') return
    choose(before)
    draw({ note: original, before })
    auditionPitch(original.p, original.t)
  }
  function move(e) {
    const g = gesture.current
    const { beat, p } = coords(e)
    if (!g) {
      if (e.pointerType === 'mouse') setHover({ p, t: startOfCell(beat, step, total) })
      return
    }
    if (g.id !== e.pointerId) return
    if (g.mode === 'pan') {
      scroll.current.scrollLeft = g.scroll + g.x - e.clientX
      setLow(
        clamp(g.low + Math.round(((e.clientY - g.y) * rows) / surface.current.clientHeight), 0, maxLow),
      )
      return
    }
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return
    g.moved = true
    const note = dragNote(g, beat, p, step, total)
    if (note.p !== g.note.p) auditionPitch(note.p, note.t)
    g.note = note
    draw({ note, before: g.before })
  }
  function finish(e, cancel = false) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (!cancel && (g.moved || g.mode === 'pan' || e.clientX !== g.x || e.clientY !== g.y)) move(e)
    gesture.current = null
    draw(null)
    if (cancel || g.mode === 'pan' || !canEdit) return
    const { note, before } = g
    if (before && before.p === note.p && before.d === note.d && before.t === note.t) return
    apply(before, note)
  }
  function changeTool(v) {
    setTool(v)
    setHover(null)
    surface.current.focus({ preventScroll: true })
  }
  const styles = (n) => ({
    top: percent((high - n.p) / rows),
    left: percent(n.t / total),
    width: percent(n.d / total),
    backgroundImage: appearance(n, cs),
  })
  const noteNodes = useMemo(
    () =>
      s.notes.map((n, j) => {
        if (n.p > high || n.p < low || n === draft?.before) return null
        return (
          <div
            key={j}
            data-note={j}
            data-pitch={n.p}
            className={'rollNote' + (selected === n ? ' picked' : '')}
            aria-label={pitch(n.p) + ' · ' + beats(n.t) + '박부터 ' + beats(n.d) + '박'}
            title={pitch(n.p) + ' · ' + beats(n.d) + '박'}
            style={styles(n)}
          >
            <span className="grip" title="끌어서 음표 길이 변경" />
          </div>
        )
      }),
    [s.notes, low, cs, total, selected, draft?.before],
  )
  return (
    <div className="piano" style={{ '--rows': rows }}>
      <div className="rollTools row">
        <div className="row toolSet">
          {tools.map(([id, label, Icon]) => (
            <button
              key={id}
              aria-pressed={tool === id}
              disabled={!canEdit}
              onClick={() => changeTool(id)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
        <label className="row">
          눈금
          <select
            aria-label="입력 눈금"
            value={step}
            onChange={(e) => {
              setStep(+e.target.value)
              surface.current.focus({ preventScroll: true })
            }}
          >
            {[1, 0.5, 0.25, 0.125].map((v) => (
              <option key={v} value={v}>
                {4 / v}분음표
              </option>
            ))}
          </select>
        </label>
        <div className="row register">
          <button
            title="한 옥타브 아래로"
            aria-label="한 옥타브 아래로"
            disabled={!low}
            onClick={() => setLow(Math.max(0, low - 12))}
          >
            <ChevronDown />
          </button>
          <span>
            {pitch(low)} – {pitch(high)}
          </span>
          <button
            title="한 옥타브 위로"
            aria-label="한 옥타브 위로"
            disabled={high === 127}
            onClick={() => setLow(Math.min(maxLow, low + 12))}
          >
            <ChevronUp />
          </button>
        </div>
        <div className="row noteInfo">
          {current ? (
            <>
              <b>{pitch(current.p)}</b>
              {beats(current.d)}박
            </>
          ) : (
            s.notes.length + '개 음표'
          )}
        </div>
        <button
          className="delNote"
          disabled={!selected || !canEdit}
          onClick={() => apply(selected, null)}
        >
          <Trash2 />
          음표 삭제
        </button>
        <button
          disabled={total >= 8192 || !canEdit}
          onClick={() => {
            revealEnd.current = true
            addBar()
          }}
        >
          <Plus />
          마디 추가
        </button>
      </div>
      <div className="rollBody">
        <div className="keys">
          <div className="rulerLabel">마디</div>
          {pitches.map((p) => (
            <button
              key={p}
              className={
                'pianoKey ' +
                (isBlack(p) ? 'black' : '') +
                (pc(p) === 0 ? ' tonic' : '') +
                ((draft?.note.p ?? hover?.p) === p ? ' highlighted' : '')
              }
              title={pitch(p)}
              aria-label={pitch(p) + ' 듣기'}
              onClick={() => auditionPitch(p)}
            >
              {pitch(p)}
            </button>
          ))}
        </div>
        <div className="scroll" ref={scroll}>
          <div
            className="sequence"
            ref={area}
            style={{ width: Math.max(100, zoom * 100) + '%', minWidth }}
          >
            <div
              className="ruler"
              style={{ '--bar': percent(4 / total) }}
              title="눌러서 재생 위치 이동"
              onPointerDown={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                seek(startOfCell(((e.clientX - box.left) * total) / box.width, step, total))
              }}
            >
              {Array.from({ length: total / 4 }, (_, j) => (
                <span key={j}>{j + 1}</span>
              ))}
            </div>
            <div
              className={'rollSurface ' + tool}
              ref={surface}
              tabIndex={0}
              role="application"
              aria-label="멜로디 피아노 롤"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={(e) => finish(e)}
              onPointerCancel={(e) => finish(e, true)}
              onPointerLeave={() => setHover(null)}
              onLostPointerCapture={(e) => finish(e, true)}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={key}
              style={{
                '--cell': percent(step / total),
                '--beat': percent(1 / total),
                '--bar': percent(4 / total),
              }}
            >
              {pitches.map((p) => (
                <div
                  className={'pitchRow ' + (isBlack(p) ? 'black' : '') + (pc(p) === 0 ? ' tonic' : '')}
                  data-row={p}
                  key={p}
                />
              ))}
              {hover && !draft && tool === 'draw' && canEdit && (
                <div
                  className="rollGhost"
                  style={{
                    left: percent(hover.t / total),
                    top: percent((high - hover.p) / rows),
                    width: percent(step / total),
                  }}
                />
              )}
              {noteNodes}
              {draft && <div className="rollNote picked draft" style={styles(draft.note)} />}
            </div>
            {children}
            <div className="cursor" style={{ left: percent(cursor / total) }} />
          </div>
        </div>
      </div>
      <div className="rollHelp">
        {previewing
          ? '미리 듣기를 정지하면 다시 편집할 수 있어요.'
          : tool === 'erase'
            ? '삭제할 음표를 누르세요.'
            : tool === 'pan'
              ? '화면을 끌어 다른 마디나 음역으로 이동하세요.'
              : '빈칸을 눌러 입력하고, 음표를 끌어 옮기세요. 오른쪽 끝을 끌면 길이가 바뀌어요.'}
        {hidden > 0 && <b>음역 밖 {hidden}개</b>}
      </div>
    </div>
  )
}
