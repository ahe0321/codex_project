import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Trash2, Download, Upload } from 'lucide-react'
import { Dialog } from './Dialog'
import { usePresetLibrary } from './PastePresets'
import { MelodyPresets } from './MelodyPresets'
import { BarPresets } from './BarPresets'
import { PresetFiles } from './PresetFiles'
import { Header, Stage } from './Stage'
import { Panels, download } from './Panels'
import { patternsOf, validPatterns } from './accompaniment'
import { DRUM, drumsOf, validDrums } from './drums'
import { barSettings, changeBar, validBars, parts } from './bars'
import { validMix, mixPatch, mixAt, validProgram } from './mix'
import { allPasteFields, captureBars, pastePlan, replaceBarSettings } from './barClipboard'
import { Player, decode } from './audio'
import {
  sample,
  patterns,
  repeat,
  shift,
  base,
  barsOf,
  analyze,
  tones,
  replace,
  lengthOf,
  noteEnd,
  transpose,
  voicings,
  bassNote,
  timed,
} from './harmony'
import { instrumentsOf, isSelection } from './instruments'
import bankUrl from './bank/TimGM6mb.sf2?url&inline'
import bankLicense from './bank/LICENSE.txt?raw'
import licenses from './licenses.txt?raw'
import './style.css'

const player = new Player(bankUrl)
// Notify the timeline without recalculating every recommendation on each audio tick.
let position = 0
const listeners = new Set()
const clock = {
  get: () => position,
  subscribe: (fn) => {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
}
function setCursor(t) {
  position = t
  for (const fn of listeners) fn()
}
const makeId = () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
const libraryKey = 'rihamo.phrases.v1'
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
const isPC = (x) => Number.isInteger(x) && x >= 0 && x < 12
function valid(s) {
  return (
    s &&
    isPC(s.key) &&
    typeof s.minor === 'boolean' &&
    Number.isInteger(s.bpm) &&
    s.bpm >= 20 &&
    s.bpm <= 320 &&
    typeof s.file === 'string' &&
    (s.accompaniment == null || validPatterns(s.accompaniment)) &&
    (s.drums == null || validDrums(s.drums)) &&
    validBars(s.barPatterns) &&
    validMix(s) &&
    (s.instruments == null || isSelection(s.instruments)) &&
    Array.isArray(s.notes) &&
    (s.edited == null || typeof s.edited === 'boolean') &&
    s.notes.length <= 50000 &&
    s.notes.every(
      (n, i) =>
        Number.isInteger(n.p) &&
        n.p >= 0 &&
        n.p <= 127 &&
        Number.isFinite(n.t) &&
        n.t >= 0 &&
        n.t + n.d <= 8192 &&
        Number.isFinite(n.d) &&
        n.d > 0 &&
        Number.isFinite(n.v) &&
        n.v >= 0 &&
        n.v <= 1 &&
        (!i || s.notes[i - 1].t <= n.t),
    ) &&
    Array.isArray(s.cs) &&
    s.cs.length > 0 &&
    s.cs.length <= 8192 &&
    lengthOf(s.cs) <= 8192 &&
    s.cs.every(
      (c) =>
        isPC(c.r) &&
        typeof c.q === 'string' &&
        Object.hasOwn(tones, c.q) &&
        (c.b == null || isPC(c.b)) &&
        (c.k == null || isPC(c.k)) &&
        Number.isFinite(c.d) &&
        c.d >= 0.125 &&
        c.d <= 32,
    )
  )
}
function App() {
  const [s, set] = useState(sample),
    [i, select] = useState(2),
    [tab, setTab] = useState(0)
  const [past, setPast] = useState([]),
    [future, setFuture] = useState([])
  const [playing, setPlaying] = useState(false),
    [previewId, setPreview] = useState('')
  const [solo, setSolo] = useState(null)
  const [bar, setBar] = useState(null)
  const [selection, setSelection] = useState(null)
  const [clipboard, setClipboard] = useState(null)
  const presetLibrary = usePresetLibrary()
  const [pasteFields, setPasteFields] = useState(allPasteFields)
  const [editing, setEditing] = useState(false)
  const [audition, setAudition] = useState(null)
  const [options, setOptions] = useState({ loop: true, click: false, smooth: true })
  const [modal, open] = useState(''),
    [message, notify] = useState(''),
    timeout = useRef()
  const [dark, setDark] = useState(() => read('rihamo.dark', false))
  const [library, store] = useState(() => {
      const data = read(libraryKey, [])
      return Array.isArray(data) ? data.filter((a) => a && typeof a.name === 'string' && valid(a.s)) : []
    }),
    [active, setActive] = useState(null),
    [name, setName] = useState('')
  const [pending, pend] = useState(null),
    [deleting, del] = useState(null)
  const midi = useRef(),
    backup = useRef()
  const total = Math.ceil(Math.max(lengthOf(s.cs), barsOf(s.notes) * 4) / 4) * 4
  const selectedBars = selection ? [...selection.targets] : bar == null ? [] : [bar]
  const plan = pastePlan(clipboard, selectedBars, total / 4)
  const displayed = audition || s
  const displayTotal = audition
    ? Math.ceil(Math.max(lengthOf(audition.cs), barsOf(audition.notes) * 4) / 4) * 4
    : total
  const toast = (text) => {
    notify(text)
    clearTimeout(timeout.current)
    timeout.current = setTimeout(() => notify(''), 3000)
  }
  function stop() {
    player.stop()
    setPlaying(false)
    setPreview('')
    setAudition(null)
  }
  const seek = (t) => {
    stop()
    setCursor(t)
  }
  function run(project, from, end, id = '', opts = options) {
    if (from >= end) from = 0
    setPlaying(true)
    setPreview(id)
    setAudition(project === s || id === '교체' ? null : project)
    try {
      player.play(project, from, end, { ...opts, loop: !id && opts.loop }, setCursor, () => {
        stop()
        setCursor(id ? Math.min(from, total) : 0)
      })
    } catch {
      stop()
      toast('오디오를 시작할 수 없습니다. 브라우저 소리 설정을 확인하세요.')
    }
  }
  const play = (from = clock.get(), opts) =>
    run(s, from, Math.max(lengthOf(s.cs), ...s.notes.map((a) => a.t + a.d)), '', opts)
  function preview(id, project, t, end) {
    setSelection(null)
    if (id === previewId) {
      stop()
      setCursor(Math.min(t, total))
      return
    }
    run(project, t, end, id)
  }
  function changeArrangement(previous, project, targets) {
    // Rebuild each affected audio queue once, regardless of selection size.
    const changes = Array.from({ length: DRUM + 1 }, () => ({ levels: false, bars: [] }))
    for (const target of targets) {
      const before = mixAt(previous, target),
        after = mixAt(project, target)
      const oldPatterns = barSettings(previous, target),
        newPatterns = barSettings(project, target)
      changes.forEach((change, track) => {
        const part = parts[track - 1]
        if (before.volumes[track] !== after.volumes[track]) change.levels = true
        if (before.ids[track] !== after.ids[track] || (part && oldPatterns[part] !== newPatterns[part]))
          change.bars.push(target)
      })
    }
    changes.forEach((change, track) => {
      if (change.levels) player.setVolume(project, track)
      if (change.bars.length) player.changePattern?.(project, track, change.bars)
    })
  }
  // Keep a single transport while comparing. Only the changed channels are
  // rescheduled, leaving the editor cursor, selection and undo history alone.
  function listenPreset({ project, from, end, rotation }, tick, done, loop) {
    stop()
    try {
      player.play(project, from, end, { ...options, loop, rotation }, tick, done)
      return {
        stop: () => player.stop(),
        switchTo(next, targets) {
          changeArrangement(project, next, targets)
          project = next
        },
      }
    } catch (error) {
      player.stop()
      throw error
    }
  }
  function blankMelody() {
    if (s.notes.length)
      commit(
        { ...s, notes: [], file: '', edited: true },
        0,
        '코드는 그대로 두고 멜로디를 비웠어요. 실행 취소로 복원할 수 있어요.',
        false,
        null,
      )
    else seek(0)
    setTab(0)
    setEditing(true)
    close()
  }
  function auditionPitch(p, time) {
    if (playing) stop()
    try {
      player.audition([p], 0, s, time == null ? bar : Math.floor(time / 4))
    } catch {
      toast('소리를 재생할 수 없어요. 브라우저 설정을 확인하세요.')
    }
  }
  function listenTrack(track, project = s) {
    if (playing) return
    const c = timed(s.cs)[i]
    const pitches =
      track === 1
        ? voicings(s.cs, options.smooth)[i]
        : track === 2
          ? [bassNote(c)]
          : [s.notes.find((n) => n.t + n.d > c.t)?.p ?? s.notes[0]?.p ?? 60 + s.key]
    try {
      player.audition(pitches, track, project, bar, 0.85)
    } catch {
      toast('악기 소리를 재생할 수 없어요. 브라우저 설정을 확인하세요.')
    }
  }
  function selectAllBars() {
    setSelection({ targets: new Set(Array.from({ length: total / 4 }, (_, n) => n)), anchor: null })
  }
  function extendRange(end) {
    const first = plan.targets[0]
    if (first == null || end < first + clipboard.length - 1 || end >= total / 4) return
    if (solo || previewId) stop()
    notify('')
    const targets = new Set(Array.from({ length: end - first + 1 }, (_, i) => first + i))
    setSelection({ targets, anchor: first })
  }
  function startSelection() {
    if (solo || previewId) stop()
    notify('')
    setSelection({ targets: new Set(), anchor: null })
  }
  function chooseBar(value, event) {
    if (value != null && (selection || event?.shiftKey || event?.ctrlKey || event?.metaKey)) {
      if (solo || previewId) stop()
      notify('')
      const previous = bar != null && bar !== clipboard?.[0].source ? bar : null
      const targets = new Set(selection ? selection.targets : previous == null ? [] : [previous])
      const anchor = selection ? selection.anchor : bar
      if (event?.shiftKey && anchor != null) {
        for (let n = Math.min(anchor, value); n <= Math.max(anchor, value); n++) targets.add(n)
      } else if (targets.has(value)) targets.delete(value)
      else targets.add(value)
      setSelection({ targets, anchor: value })
      return
    }
    focusBar(value)
  }
  function focusBar(value) {
    setSelection(null)
    if (solo || previewId) stop()
    setBar(value)
    if (value != null) {
      if (!playing || previewId) setCursor(value * 4)
      const j = timed(s.cs).findIndex((c) => c.t + c.d > value * 4)
      if (j >= 0) select(j)
    }
  }
  function playBar() {
    if (bar == null) return
    preview('마디 듣기', s, bar * 4, Math.min(bar * 4 + 4, Math.max(lengthOf(s.cs), noteEnd(s.notes))))
  }
  function listenPattern(track, project = s) {
    if (playing) return
    if (track === solo?.track && project === s) {
      player.stop()
      return
    }
    try {
      const position = player.auditionPattern(
        project,
        track,
        i,
        options.smooth,
        () => setSolo(null),
        bar,
      )
      setSolo({ track, position })
    } catch {
      stop()
      toast('반주를 재생할 수 없어요. 브라우저 소리 설정을 확인하세요.')
    }
  }
  function updateMixer(patch, continuing = false) {
    if (!continuing) setPast([...past.slice(-79), { s, i, active, bar }])
    setFuture([])
    set({ ...s, ...patch })
    if (audition) setAudition({ ...audition, ...patch })
  }
  function applyPattern(track, patch, scope = bar) {
    updateMixer(patch)
    const project = { ...s, ...patch }
    if (playing) player.changePattern?.({ ...displayed, ...patch }, track, scope)
    else if (barSettings(project, bar)[parts[track - 1]] !== 'off') listenPattern(track, project)
    else if (solo) player.stop()
  }
  function setPattern(track, id) {
    const part = parts[track - 1]
    if (bar != null) {
      const barPatterns = changeBar(s, bar, part, id)
      if (validBars(barPatterns)) applyPattern(track, { barPatterns })
    } else if (track === DRUM) {
      setDrums({ pattern: id })
    } else {
      const accompaniment = { ...patternsOf(s), [part]: id }
      if (validPatterns(accompaniment)) applyPattern(track, { accompaniment })
    }
  }
  function setDrums(patch) {
    const drums = { ...drumsOf(s), ...patch }
    if (validDrums(drums)) applyPattern(DRUM, { drums }, null)
  }
  function copyBar() {
    if (!selectedBars.length) return
    const clips = captureBars(s, selectedBars)
    setClipboard(clips)
    setPasteFields(allPasteFields)
    if (selection) focusBar(clips.length === 1 ? clips[0].source : null)
    toast(
      clips.length === 1
        ? clips[0].source +
            1 +
            '마디 설정을 복사했어요. ‘붙여넣기 옵션’에서 원하는 항목만 고를 수 있어요.'
        : clips.length + '개 마디의 설정을 복사했어요. 붙여넣을 첫 마디를 선택하세요.',
    )
  }
  function applyBar(
    clip,
    targets = clip ? plan.targets : selectedBars,
    fields = clip ? pasteFields : allPasteFields,
    presetName,
  ) {
    if (!targets.length) return
    const patch = replaceBarSettings(s, targets, clip, fields)
    const focus = !!(selection || presetName)
    if (focus) focusBar(presetName || clip?.length > 1 ? targets[0] : targets.at(-1))
    if (!patch) {
      if (clip) toast('이미 같은 설정이에요.')
      return
    }
    updateMixer(patch)
    if (playing && !(focus && previewId)) {
      const project = { ...displayed, ...patch }
      changeArrangement(displayed, project, targets)
    } else player.stop()
    if (clip) {
      const label = targets.length > 1 ? targets.length + '개 마디' : targets[0] + 1 + '마디'
      toast(
        presetName
          ? label + '에 ‘' + presetName + '’ 설정을 적용했어요.'
          : plan.repeating
            ? label + '에 ' + clip.length + '마디 설정을 반복해서 붙여넣었어요.'
            : label + '에 설정을 붙여넣었어요.',
      )
    }
  }
  function pasteBar() {
    if (!pasteFields.size) toast('붙여넣기 옵션에서 항목을 하나 이상 선택하세요.')
    else if (plan.error) toast(plan.error)
    else if (clipboard) applyBar(clipboard)
  }
  function setInstrument(track, program) {
    if (program == null ? bar == null : !validProgram(track, program)) return
    const patch = mixPatch(s, bar, track, 'program', program)
    updateMixer(patch)
    const project = { ...s, ...patch }
    if (playing) player.changePattern?.({ ...displayed, ...patch }, track, bar)
    else if (track !== DRUM) listenTrack(track, project)
    else if (barSettings(project, bar).drums !== 'off') listenPattern(track, project)
    else
      listenPattern(track, {
        ...project,
        barPatterns: undefined,
        drums: { ...drumsOf(project), pattern: 'pop' },
      })
  }
  function setVolume(track, value, continuing = false) {
    if (value == null && bar == null) return
    const patch = mixPatch(s, bar, track, 'volume', value)
    updateMixer(patch, continuing)
    player.setVolume({ ...displayed, ...patch }, track)
  }
  function editNotes(notes) {
    const here = clock.get()
    commit({ ...s, notes, edited: true }, i, '', false, active, true)
    setCursor(Math.min(here, Math.max(lengthOf(s.cs), barsOf(notes) * 4)))
  }
  function applyTake(project, paired) {
    commit(
      project,
      i,
      paired ? '멜로디와 마디 설정을 함께 적용했어요.' : '코드에 맞춰 멜로디를 적용했어요.',
      false,
      active,
      true,
    )
    setSelection(null)
    close()
  }
  function addBar() {
    const last = s.cs.at(-1)
    const extra = total - lengthOf(s.cs)
    const padding =
      extra > 0
        ? Array.from({ length: Math.ceil(extra / 4) }, (_, j) => ({
            ...last,
            d: Math.min(4, extra - 4 * j),
          }))
        : []
    commit({ ...s, cs: [...s.cs, ...padding, { ...last, d: 4 }] }, s.cs.length + padding.length)
  }
  function selectBlock(j) {
    setSelection(null)
    select(j)
    if (bar != null) {
      const c = timed(s.cs)[j]
      if (c.t >= (bar + 1) * 4 || c.t + c.d <= bar * 4) {
        if (solo) player.stop()
        setBar(Math.floor(c.t / 4))
      }
    }
    if (tab === 0 || tab === 4) setTab(1)
  }
  function commit(
    project,
    j = i,
    msg = '',
    hear = false,
    id = active,
    keepPosition = false,
    newPhrase = false,
  ) {
    if (!valid(project)) {
      toast('지원 범위를 벗어났어요. 최대 2,048마디, 음표 50,000개까지 편집할 수 있어요.')
      return
    }
    if (!keepPosition || playing) stop()
    setPast([...past.slice(-79), { s, i, active, bar }])
    setFuture([])
    const count = Math.ceil(Math.max(lengthOf(project.cs), noteEnd(project.notes)) / 4)
    if (newPhrase || count !== total / 4) setSelection(null)
    if (newPhrase || (bar != null && bar >= count)) setBar(null)
    for (const key of ['barPatterns', 'barMix']) {
      if (project[key] && Object.keys(project[key]).some((k) => +k >= count)) {
        project = {
          ...project,
          [key]: Object.fromEntries(Object.entries(project[key]).filter(([k]) => +k < count)),
        }
      }
    }
    set(project)
    j = Math.max(0, Math.min(j, project.cs.length - 1))
    select(j)
    setActive(id)
    const t = lengthOf(project.cs.slice(0, j))
    if (!keepPosition) setCursor(0)
    if (msg) toast(msg)
    else notify('')
    if (hear)
      run(
        project,
        Math.max(0, t - (project.cs[j - 1]?.d || 0)),
        t + project.cs[j].d + (project.cs[j + 1]?.d || 0),
        '교체',
      )
  }
  function history(back) {
    const a = back ? past : future
    if (!a.length) return
    const entry = a.at(-1)
    stop()
    notify('')
    setCursor(0)
    set(entry.s)
    select(entry.i)
    setSelection(null)
    setBar(entry.bar)
    setActive(entry.active)
    if (back) {
      setPast(past.slice(0, -1))
      setFuture([...future, { s, i, active, bar }])
    } else {
      setFuture(future.slice(0, -1))
      setPast([...past, { s, i, active, bar }])
    }
  }
  const undo = () => history(true),
    redo = () => history(false)
  function split(d) {
    const c = s.cs[i]
    if (d > 0 && d < c.d) {
      commit(replace(s, i, { ...c, d }, { ...c, d: c.d - d }), i + 1)
      setTab(1)
    }
  }
  function move(step) {
    const cs = s.cs.slice()
    ;[cs[i], cs[i + step]] = [cs[i + step], cs[i]]
    commit({ ...s, cs }, i + step)
  }
  const remove = () => {
    if (s.cs.length > 1) commit(replace(s, i))
  }
  const swap = (j, a) => commit(replace(s, j, { ...s.cs[j], r: a.r, q: a.q, b: null }), j, '', true)
  function replaceAt(j, raw) {
    try {
      const [r, q] = JSON.parse(raw)
      if (isPC(r) && Object.hasOwn(tones, q)) swap(j, { r, q })
    } catch {}
  }
  function loadTrack(data, track) {
    const { key, minor, bpm, file } = data,
      notes = track.notes
    if (notes.length > 50000 || barsOf(notes) > 2048) {
      open('')
      toast('최대 2,048마디, 음표 50,000개까지 지원해요.')
      return
    }
    const model = {
      key,
      minor,
      bpm,
      file,
      notes,
      instruments: instrumentsOf(s),
      volumes: mixAt(s).volumes,
      accompaniment: patternsOf(s),
      drums: drumsOf(s),
    }
    const ranked = patterns
      .map((p) => {
        const cs = repeat(
          p.cs.map((a) => shift(a, base(model))),
          4 * barsOf(notes),
        )
        return { cs, ...analyze(notes, cs) }
      })
      .sort((a, b) => b.score - a.score)
    commit(
      { ...model, cs: ranked[0].cs },
      0,
      '멜로디에 맞는 진행을 적용했어요. 키와 템포를 확인하세요.',
      false,
      null,
      false,
      true,
    )
    open('')
    setTab(0)
    setEditing(false)
    pend(null)
  }
  async function importFile(file) {
    stop()
    if (!file) return
    if (file.size > 8 * 1024 * 1024) {
      toast('8MB 이하의 MIDI 파일을 열어 주세요.')
      return
    }
    try {
      const bytes = await file.arrayBuffer()
      if (new DataView(bytes).getUint32(0) !== 0x4d546864) throw Error()
      const data = { ...decode(bytes), file: file.name }
      if (data.tracks.length === 1) loadTrack(data, data.tracks[0])
      else {
        pend(data)
        open('멜로디 트랙 선택')
      }
    } catch {
      toast('읽을 수 있는 멜로디 MIDI 파일(.mid, .midi)을 선택하세요.')
    }
  }
  function persist(rows) {
    try {
      localStorage.setItem(libraryKey, JSON.stringify(rows))
      store(rows)
      return true
    } catch {
      open('')
      toast('브라우저 저장 공간이 부족해요. 목록을 파일로 백업해 주세요.')
      return false
    }
  }
  const current = library.find((row) => row.id === active)
  function saveDialog(asNew = false) {
    stop()
    setName(
      !asNew && current
        ? current.name
        : s.file?.replace(/\.midi?$/i, '') || '나의 프레이즈 ' + (library.length + 1),
    )
    open(asNew ? '다른 이름으로 저장' : '프레이즈 저장')
  }
  function save(label, id) {
    const row = { id: id ?? makeId(), name: label.trim(), s }
    if (!row.name) return
    if (persist([row, ...library.filter((a) => a.id !== row.id)])) {
      setActive(row.id)
      open('')
      toast('이 브라우저에 프레이즈를 저장했어요.')
    }
  }
  async function restore(file) {
    if (!file) return
    try {
      const rows = JSON.parse(await file.text())
      if (
        !Array.isArray(rows) ||
        !rows.length ||
        !rows.every((a) => typeof a.name === 'string' && valid(a.s))
      )
        throw Error()
      if (persist([...rows.map((a) => ({ id: makeId(), name: a.name, s: a.s })), ...library])) {
        open('')
        toast(rows.length + '개 프레이즈를 목록에 추가했어요.')
      }
    } catch {
      open('')
      toast('올바른 리하모 백업 파일을 선택하세요.')
    }
  }
  const show = (which) => {
    stop()
    open(which)
  }
  const close = () => open('')
  const reset = () => {
    commit(sample(), 2, '예시 멜로디를 불러왔어요.', false, null, false, true)
    setTab(0)
    setEditing(false)
    close()
  }
  useEffect(() => {
    const key = (e) => {
      if (
        e.defaultPrevented ||
        modal ||
        e.target.closest('dialog') ||
        e.isComposing ||
        e.target.isContentEditable
      )
        return
      const k = e.key.toLowerCase(),
        ctrl = e.metaKey || e.ctrlKey
      if (selection && k === 'escape') {
        e.preventDefault()
        setSelection(null)
        return
      }
      if (
        ctrl &&
        !e.altKey &&
        !e.shiftKey &&
        (bar != null || selection) &&
        (k === 'c' || k === 'v' || (selection && k === 'a')) &&
        (e.target === document.body || e.target.closest('.mixer,.grid')) &&
        !window.getSelection()?.toString()
      ) {
        if (k === 'v' && !clipboard) return
        e.preventDefault()
        if (e.repeat) return
        if (k === 'a') selectAllBars()
        else if (k === 'c') copyBar()
        else pasteBar()
        return
      }
      if (selection && !ctrl && ['delete', 's', 'arrowleft', 'arrowright'].includes(k)) return
      if (e.target.closest('.pasteOptions')) {
        if (!ctrl || !['z', 'y', 's'].includes(k)) return
      } else if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return
      if (ctrl && k === 's') current ? save(current.name, active) : saveDialog()
      else if (ctrl && k === 'z') e.shiftKey ? redo() : undo()
      else if (ctrl && k === 'y') redo()
      else if (ctrl || e.altKey) return
      else if (k === ' ') playing ? stop() : play()
      else if (k === 'home') seek(0)
      else if (editing && ['arrowleft', 'arrowright', 'delete', 'backspace', 's'].includes(k)) return
      else if (k === 'arrowleft') selectBlock(Math.max(0, i - 1))
      else if (k === 'arrowright') selectBlock(Math.min(s.cs.length - 1, i + 1))
      else if (k === 'delete') remove()
      else if (k === 's') split(s.cs[i].d / 2)
      else if (k === '?') show('도움말')
      else if (k === 'escape') stop()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <div className={dark ? 'app dark' : 'app'}>
      <Header
        {...{ s, commit, undo, redo, dark }}
        canUndo={!!past.length}
        canRedo={!!future.length}
        editKey={(v) =>
          commit(
            transpose(
              s,
              v - s.key > 6 ? v - s.key - 12 : v - s.key < -6 ? v - s.key + 12 : v - s.key,
              0,
              false,
            ),
            i,
            '멜로디는 유지하고 코드의 키를 바꿨어요.',
          )
        }
        openSave={() => saveDialog()}
        openList={() => show('프레이즈 목록')}
        help={() => show('도움말')}
        toggle={() => {
          setDark(!dark)
          try {
            localStorage.setItem('rihamo.dark', JSON.stringify(!dark))
          } catch {}
        }}
      />
      <input
        hidden
        type="file"
        ref={midi}
        accept=".mid,.midi,audio/midi"
        onChange={(e) => {
          importFile(e.target.files[0])
          e.target.value = ''
        }}
      />
      <input
        hidden
        type="file"
        ref={backup}
        accept=".json"
        onChange={(e) => {
          restore(e.target.files[0])
          e.target.value = ''
        }}
      />
      <Stage
        {...{
          split,
          replaceAt,
          playing,
          options,
          setVolume,
          seek,
          stop,
          play,
          importFile,
          setInstrument,
          listenTrack,
          setPattern,
          listenPattern,
          solo,
        }}
        {...{ editing, editNotes, blankMelody, auditionPitch, addBar, toast }}
        openMelodyPresets={() => {
          stop()
          open('멜로디 프리셋')
        }}
        toggleEditor={() => {
          stop()
          setEditing(!editing)
        }}
        s={displayed}
        bar={bar}
        chooseBar={chooseBar}
        resetBar={() => applyBar(null)}
        batch={{
          clipboard,
          pasteFields,
          setPasteFields,
          openBarPresets: () => {
            if (solo || previewId) stop()
            open('마디 프리셋')
          },
          presetLibrary: { ...presetLibrary, openFiles: () => open('붙여넣기 프리셋 파일') },
          toast,
          plan,
          barCount: total / 4,
          extendRange,
          selection,
          startSelection,
          selectAllBars,
          cancel: () => setSelection(null),
          clearClipboard: () => setClipboard(null),
        }}
        copyBar={copyBar}
        pasteBar={pasteBar}
        playBar={playBar}
        barPlaying={previewId === '마디 듣기'}
        total={displayTotal}
        previewing={audition ? previewId : null}
        clock={clock}
        index={Math.min(i, displayed.cs.length - 1)}
        select={selectBlock}
        setOption={(k, v) => {
          const opts = { ...options, [k]: v }
          setOptions(opts)
          if (playing) run(displayed, clock.get(), player.end, previewId, opts)
        }}
        open={() => midi.current.click()}
      />
      <Panels
        {...{ s, i, tab, commit, swap, split, move, remove, previewId, preview, toast, reset }}
        setTab={(j) => {
          if (previewId) stop()
          setTab(j)
        }}
        smooth={options.smooth}
      />
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
      {modal && (
        <Dialog title={modal} close={close}>
          {modal === '멜로디 프리셋' && (
            <MelodyPresets
              song={s}
              selected={selectedBars}
              listen={listenPreset}
              close={close}
              apply={applyTake}
            />
          )}
          {modal === '마디 프리셋' && (
            <BarPresets
              song={s}
              selected={selectedBars}
              count={total / 4}
              options={presetLibrary.presets}
              apply={applyBar}
              applyTake={applyTake}
              listen={listenPreset}
              close={close}
              toast={toast}
            />
          )}
          {modal === '붙여넣기 프리셋 파일' && (
            <PresetFiles {...presetLibrary} close={close} toast={toast} />
          )}
          {modal === '멜로디 트랙 선택' && (
            <>
              <p>{pending.file} · 사용할 트랙을 선택하세요.</p>
              {pending.tracks.map((a, j) => (
                <button key={j} className="listItem" onClick={() => loadTrack(pending, a)}>
                  {a.name} · 음표 {a.notes.length}개
                </button>
              ))}
            </>
          )}
          {(modal === '프레이즈 저장' || modal === '다른 이름으로 저장') && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                save(name, modal === '프레이즈 저장' ? current?.id : null)
              }}
            >
              <label>
                프레이즈 이름
                <input
                  required
                  autoFocus
                  maxLength="100"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <p>멜로디와 코드 진행, 마디별 악기·볼륨·반주 패턴을 현재 브라우저에 저장해요.</p>
              <div className="row tools">
                {current && modal === '프레이즈 저장' && (
                  <button
                    disabled={!name.trim()}
                    type="button"
                    className="outline"
                    onClick={() => save(name, null)}
                  >
                    새 사본 저장
                  </button>
                )}
                <button className="primary" disabled={!name.trim()}>
                  {current && modal === '프레이즈 저장' ? '덮어쓰기' : '저장'}
                </button>
              </div>
            </form>
          )}
          {modal === '프레이즈 목록' && (
            <>
              {!library.length && <p>아직 저장한 프레이즈가 없어요.</p>}
              {library.map((row) => (
                <div className="row" key={row.id}>
                  <button
                    className="listItem"
                    onClick={() => {
                      commit(row.s, 0, '프레이즈를 불러왔어요.', false, row.id, false, true)
                      close()
                      setEditing(!row.s.notes.length)
                      setTab(0)
                    }}
                  >
                    {row.name} · {row.s.bpm} BPM
                  </button>
                  <button
                    aria-label={row.name + ' 삭제'}
                    onClick={() => {
                      del(row)
                      open('프레이즈 삭제')
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
              <div className="row tools">
                <button className="outline" onClick={blankMelody}>
                  새 멜로디
                </button>
                <button className="outline" onClick={() => saveDialog(true)}>
                  다른 이름으로 저장
                </button>
                <button
                  disabled={!library.length}
                  className="outline"
                  onClick={() =>
                    download(JSON.stringify(library), 'application/json', '리하모-백업.json')
                  }
                >
                  <Download />
                  전체 백업
                </button>
                <button className="outline" onClick={() => backup.current.click()}>
                  <Upload />
                  백업 불러오기
                </button>
              </div>
              <p>
                저장한 프레이즈는 이 브라우저에만 남아요. 다른 기기로 옮길 때는 백업 파일을 사용하세요.
              </p>
            </>
          )}
          {modal === '프레이즈 삭제' && (
            <>
              <p>‘{deleting.name}’을 목록에서 삭제할까요?</p>
              <div className="row">
                <button className="outline" onClick={() => open('프레이즈 목록')}>
                  취소
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    if (persist(library.filter((a) => a.id !== deleting.id))) open('프레이즈 목록')
                  }}
                >
                  삭제
                </button>
              </div>
            </>
          )}
          {modal === '도움말' && (
            <>
              <h3>코드에 맞는 멜로디 만들기</h3>
              <p>
                ‘멜로디 프리셋’에서 스타일과 구간을 고르세요. 현재 코드에 맞춘 선율을 ‘멜로디 미리
                듣기’와 ‘원곡 듣기’로 비교할 수 있어요. ‘멜로디 적용’을 누르면 선택한 마디의 음표만
                바뀌어요. 적용한 뒤 피아노 롤에서 고치거나 실행 취소할 수 있어요.
              </p>
              <p>
                ‘자동 비교’에서 두 가지 이상을 듣고 싶은 순서대로 체크하고 ‘자동 비교 시작’을 누르세요.
                구간이 끝날 때마다 다음 멜로디로 넘어가고, 마지막에는 처음부터 반복해요. ‘자동 비교
                정지’를 누르면 순서와 구간을 다시 조정할 수 있어요. 마음에 드는 선율이 들리면 ‘현재
                멜로디 적용’을 누르세요.
              </p>
              <h3>멜로디와 마디 프리셋 조합 비교</h3>
              <p>
                ‘멜로디 프리셋’이나 ‘마디 프리셋’에서 ‘조합 비교’를 누르세요. 각 줄에서 멜로디 스타일과
                마디 프리셋을 하나씩 고르고, ‘조합 추가’와 위아래 화살표로 순서를 정하세요. ‘조합 비교
                시작’을 누르면 같은 구간을 연주할 때마다 다음 조합으로 바뀌어요.
              </p>
              <p>
                ‘자동 비교 정지’로 목록을 다시 편집할 수 있어요. ‘현재 조합 적용’을 누르면 선택한 마디의
                멜로디 음표, 네 파트의 악기와 볼륨, 반주 패턴이 함께 바뀌어요. 실행 취소 한 번으로 되돌릴
                수 있어요.
              </p>
              <h3>다른 곡에서 조합 불러오기</h3>
              <p>
                ‘조합 비교’에서 각 줄의 책갈피를 누르거나, 재생 중 ‘현재 조합 저장’을 누르고 이름을
                붙이세요. 멜로디 스타일과 마디별 악기·볼륨·패턴이 이 브라우저에 함께 저장돼요. 원래 마디
                프리셋을 수정하거나 삭제해도 저장한 조합은 그대로 남아요.
              </p>
              <p>
                다른 곡의 ‘조합 비교’에서 ‘저장한 조합’을 열고 이름과 구간을 고르세요. ‘조합 미리 듣기’로
                새 코드 진행에 맞춘 소리를 듣고, ‘조합 적용’으로 반영하거나 ‘비교에 추가’로 다른 조합과
                함께 들어볼 수 있어요.
              </p>
              <h3>저장한 조합 여러 개를 자동 비교하기</h3>
              <p>
                ‘조합 비교 → 저장한 조합’에서 ‘여러 조합 자동 비교’를 누르세요. 파일로 가져온 조합도 함께
                고를 수 있어요. 구간을 정하고 듣고 싶은 순서대로 두 개 이상 체크하거나 ‘전체 선택’을
                누르세요. 오른쪽 숫자가 재생 순서예요.
              </p>
              <p>
                ‘자동 비교 시작’을 누르면 같은 구간을 반복하며 다음 조합으로 넘어가요. 마지막 조합이
                끝나면 처음으로 돌아가요. ‘자동 비교 정지’로 구간과 순서를 다시 편집할 수 있어요. ‘현재
                조합 적용’을 눌러야 선택한 마디가 바뀌어요.
              </p>
              <h3>자동 비교 목록을 다른 곡에서 다시 쓰기</h3>
              <p>
                ‘여러 조합 자동 비교’에서 두 개 이상 체크하고 ‘목록 저장’을 누르세요. 재생 순서를
                확인하고 이름을 붙이면 각 조합의 멜로디 스타일과 마디 설정이 이 브라우저에 함께 저장돼요.
                원본 조합을 바꾸거나 삭제해도 목록에는 저장 당시 설정이 남아요.
              </p>
              <p>
                다른 곡에서 같은 화면의 ‘목록 불러오기’를 누르고 이름을 고른 뒤 ‘이 목록 불러오기’를
                누르세요. 구간을 정하고 ‘자동 비교 시작’을 누르면 새 곡의 코드와 템포로 재생해요. 순서를
                바꾼 뒤 ‘목록 저장’으로 덮어쓰거나 새 이름으로 저장할 수도 있어요.
              </p>
              <h3>여러 목록 이어 듣기</h3>
              <p>
                ‘조합 비교 → 저장한 조합 → 여러 목록 이어 듣기’를 여세요. 같은 구간에서 듣고 싶은
                순서대로 목록을 체크하고 ‘자동 비교 시작’을 누르세요. 목록마다 저장한 조합을 순서대로 한
                번씩 연주하고 마지막 목록이 끝나면 처음으로 돌아가요.
              </p>
              <p>
                같은 이름의 조합이 여러 목록에 있어도 각 목록에 저장된 설정으로 재생해요. ‘자동 비교
                정지’를 누르면 선택한 구간과 순서를 다시 조정할 수 있어요. ‘현재 조합 적용’을 누르면 지금
                듣는 조합 하나만 선택한 마디에 적용돼요.
              </p>
              <h3>이어 듣기 프리셋을 다른 곡에서 쓰기</h3>
              <p>
                ‘여러 목록 이어 듣기’에서 목록을 두 개 이상 순서대로 체크한 뒤 ‘이어 듣기 저장’을
                누르세요. 목록과 조합 순서를 확인하고 이름을 붙여 저장하세요. 원래 목록을 수정하거나
                삭제해도 프리셋에는 저장 당시의 조합과 순서가 남아요.
              </p>
              <p>
                같은 브라우저에서 다른 곡을 열고 ‘여러 목록 이어 듣기 → 이어 듣기 불러오기’에서 프리셋을
                고르세요. ‘이 프리셋 불러오기’를 누른 뒤 원하는 구간에서 ‘자동 비교 시작’을 누르세요.
                순서를 바꾸고 다시 저장할 때 새 이름을 입력하면 기존 프리셋도 유지돼요.
              </p>
              <h3>이어 듣기 프리셋을 다른 기기로 옮기기</h3>
              <p>
                ‘여러 목록 이어 듣기 → 이어 듣기 파일’에서 옮길 프리셋을 체크하고 ‘내보내기’를 누르세요.
                목록과 조합의 순서, 멜로디 스타일과 마디 설정이 JSON 파일 하나에 담겨요.
              </p>
              <p>
                다른 기기의 같은 메뉴에서 ‘파일 불러오기’로 JSON 파일을 열고 ‘선택 항목 추가’를 누르세요.
                ‘이어 듣기 불러오기’에서 가져온 프리셋을 골라 새 곡에 맞춰 들어보세요. 원래 목록이나 개별
                조합을 따로 옮기지 않아도 돼요.
              </p>
              <h3>자동 비교 목록을 다른 기기로 옮기기</h3>
              <p>
                ‘여러 조합 자동 비교 → 목록 파일’에서 옮길 목록을 선택하고 ‘내보내기’를 누르세요. 저장한
                조합 설정과 순서가 JSON 파일 하나에 담겨요. 순서를 변경했다면 먼저 ‘목록 저장’을
                누르세요.
              </p>
              <p>
                새 기기에서도 ‘조합 비교 → 저장한 조합 → 여러 조합 자동 비교 → 목록 파일’을 열 수 있어요.
                ‘파일 불러오기’로 JSON 파일을 열고 원하는 목록을 체크한 뒤 ‘선택 항목 추가’를 누르세요.
                ‘목록 불러오기’에서 가져온 목록을 선택하면 바로 비교할 수 있어요.
              </p>
              <h3>조합 프리셋을 다른 기기로 옮기기</h3>
              <p>
                ‘조합 비교’나 ‘저장한 조합’에서 ‘조합 파일’을 누르세요. 옮길 조합을 체크하고 ‘내보내기’를
                누르면 멜로디 스타일과 마디 설정이 JSON 파일 하나에 저장돼요.
              </p>
              <p>
                다른 브라우저나 기기에서 같은 메뉴의 ‘파일 불러오기’로 파일을 열고 원하는 조합을 체크한
                뒤 ‘선택 항목 추가’를 누르세요. 이름과 내용이 모두 같으면 건너뛰고 이름만 같으면 번호를
                붙여 따로 저장해요. 기존 조합과 편집 중인 곡은 그대로 유지돼요.
              </p>
              <h3>피아노 롤에서 멜로디 쓰기</h3>
              <ol>
                <li>
                  ‘새 멜로디’는 코드와 템포를 유지하면서 음표를 비워요. ‘멜로디 편집’으로 예시나 불러온
                  MIDI를 수정할 수도 있어요.
                </li>
                <li>
                  눈금을 고르고 빈칸을 누르면 한 칸 길이의 음이 생겨요. 길게 그리려면 옆으로 끌어 보세요.
                  왼쪽 건반을 누르면 음을 들어볼 수 있어요.
                </li>
                <li>
                  음표를 끌면 음높이와 시작 위치가 바뀌고 오른쪽 끝을 끌면 길이가 바뀌어요. 우클릭이나
                  지우개로 삭제하세요.
                </li>
                <li>
                  선택한 음표는 방향키로 이동하고 Shift와 좌우 방향키로 길이를 조절해요. Delete로
                  삭제하고 Esc로 선택을 해제해요.
                </li>
                <li>
                  위쪽 마디 눈금을 눌러 재생 위치를 옮기세요. 이동 도구로 화면을 끌거나 옥타브 버튼으로
                  음역을 바꿀 수 있어요.
                </li>
              </ol>
              <h3>멜로디에 코드 붙이기</h3>
              <ol>
                <li>예시로 시작하거나 MIDI를 여세요. 4/4박자, 첫 템포 기준이며 한 트랙을 사용해요.</li>
                <li>
                  키를 조절하면 멜로디는 그대로 두고 코드만 옮겨요. 장조와 단조 설정은 추천과 화성 분석에
                  적용돼요.
                </li>
                <li>
                  대표 진행을 미리 듣고 적용해 보세요. 빨간 음표가 보이면 아래 코드를 눌러 다른 화음과
                  비교하세요.
                </li>
                <li>
                  가위로 구간을 나눈 후 코드 가공이나 전조를 시도해 보세요. 위쪽 음표 영역을 누르거나
                  드래그하면 재생 위치를 옮길 수 있어요.
                </li>
                <li>작업을 마치면 프레이즈를 저장하거나 MIDI로 내보내세요.</li>
              </ol>
              <h3>마디별 악기와 볼륨</h3>
              <p>
                ‘전체 기본’에서 네 파트의 악기와 볼륨을 정하세요. 마디 번호를 누른 다음 바꾼 값은 그
                마디에만 적용돼요. 색점은 왼쪽부터 멜로디, 코드, 베이스, 드럼에 개별 설정이 있다는
                뜻이에요.
              </p>
              <p>
                악기 메뉴의 첫 항목을 선택하거나 볼륨 옆의 복원 버튼을 누르면 해당 값만 전체 기본값으로
                돌아가요. 볼륨을 0%로 내리면 파트를 음소거할 수 있어요. ‘마디 초기화’는 선택한 마디의
                악기, 볼륨, 패턴을 모두 기본값으로 되돌려요.
              </p>
              <p>
                긴 음을 연주하는 도중 악기가 바뀌면 새 악기로 음을 다시 시작해요. 볼륨만 바뀌면 음이
                이어져요. 헤드폰 버튼으로 해당 악기만 들을 수 있어요.
              </p>
              <h3>마디 설정 복사</h3>
              <p>
                원본 마디에서 ‘설정 복사’를 누르고 다른 마디를 선택해 ‘붙여넣기’를 누르세요. 네 파트의
                악기와 볼륨, 코드·베이스·드럼 패턴을 함께 옮겨요. 멜로디 음표와 코드 진행은 그대로
                유지돼요.
              </p>
              <p>
                마디를 선택한 상태에서 Ctrl+C와 Ctrl+V를 쓸 수 있어요. Mac에서는 ⌘ 키를 사용하세요. 여러
                마디에 반복해서 붙여넣거나 실행 취소로 한 번씩 되돌릴 수 있어요. 복사한 설정은
                새로고침하면 지워져요.
              </p>
              <h3>붙여넣기 옵션</h3>
              <p>
                설정을 복사하면 ‘붙여넣기 옵션’이 나타나요. 파트 이름으로 한 파트를, 열 제목으로
                악기·볼륨·반주 패턴 중 한 항목을 한꺼번에 고를 수 있어요. 칸을 하나씩 골라도 돼요.
                멜로디에는 반주 패턴이 없어요.
              </p>
              <p>
                ‘모두 해제’를 누른 뒤 베이스 볼륨과 드럼 반주 패턴만 체크하면 나머지 설정은 그대로예요.
                선택한 항목은 일반 붙여넣기, 반복 붙여넣기와 단축키에 똑같이 적용돼요. 새로 복사하면 모든
                항목이 다시 선택돼요.
              </p>
              <h3>붙여넣기 프리셋</h3>
              <p>
                ‘붙여넣기 옵션’에서 필요한 칸을 고르고 ‘프리셋 저장’을 눌러 이름을 정하세요. 다음에
                마디를 복사한 뒤 ‘내 프리셋’에서 이름을 누르면 선택한 칸만 불러와요. 악기와 볼륨, 패턴
                값은 방금 복사한 마디에서 가져와요. 대상 마디는 ‘붙여넣기’를 눌러야 바뀌어요.
              </p>
              <p>
                같은 이름으로 저장하면 기존 조합을 덮어쓸 수 있어요. 이름 옆 ×로 삭제할 수 있어요.
                프리셋은 이 브라우저에 저장되며 프레이즈 백업에는 포함되지 않아요.
              </p>
              <h3>마디 프리셋</h3>
              <p>
                한 마디나 여러 마디를 고르고 ‘마디 프리셋’ → ‘새로 저장’에서 이름을 붙이세요. 전체
                기본값을 따르는 설정도 현재의 악기, 볼륨, 반주 패턴으로 저장돼요.
              </p>
              <p>
                다른 곡에서 ‘마디 프리셋’ → ‘불러오기’로 시작 마디를 고르세요. 끝 마디를 늘리면 순서대로
                반복해요. ‘적용 항목’에서 저장한 붙여넣기 옵션으로 일부만 바꿀 수도 있어요. ‘파일’에서는
                마디 프리셋을 다른 기기로 옮길 수 있어요.
              </p>
              <p>
                ‘프리셋 미리 듣기’로 현재 곡에 설정을 입힌 소리를 듣고 ‘원곡 듣기’로 같은 구간을
                비교하세요. 선택하지 않은 중간 마디는 원래 설정으로 연주해요. ‘마디에 적용’을 누를 때만
                곡이 바뀌어요.
              </p>
              <p>
                ‘반복 비교’를 누르면 같은 구간을 계속 연주해요. 프리셋 이름이나 좌우 화살표로 바꾸거나
                ‘원곡 듣기’를 누르면 현재 박자에서 이어져요. 짧은 프리셋은 반복하고 긴 프리셋은 선택한
                길이까지만 사용해요. ‘반복 정지’를 누른 뒤에도 마지막에 고른 프리셋을 같은 구간에 적용할
                수 있어요.
              </p>
              <p>
                마디 프리셋이 두 개 이상이면 ‘자동 비교’에서 듣고 싶은 순서대로 체크하세요. ‘자동 비교
                시작’을 누르면 구간을 한 번 연주할 때마다 다음 프리셋으로 넘어가요. 마지막 프리셋
                다음에는 처음으로 돌아와요. 마음에 들면 ‘현재 프리셋 적용’을 누르세요.
              </p>
              <h3>붙여넣기 옵션 프리셋 파일 옮기기</h3>
              <p>
                ‘마디별 설정’ 또는 ‘붙여넣기 옵션’에서 ‘프리셋 파일’을 누르세요. 원하는 프리셋을 체크하고
                ‘내보내기’를 누르면 이름과 선택 항목이 JSON 파일로 저장돼요.
              </p>
              <p>
                다른 기기에서 ‘프리셋 파일’ → ‘파일 불러오기’로 이 파일을 열고 추가할 항목을 확인하세요.
                기존 조합과 이름이 모두 같으면 건너뛰고, 이름만 같으면 번호를 붙여 따로 저장해요.
              </p>
              <h3>구간 설정 복사</h3>
              <p>
                ‘여러 마디 선택’을 누르고 원본 번호를 고른 뒤 ‘선택 복사’를 누르세요. 붙여넣을 첫 마디를
                고르면 적용할 구간을 미리 볼 수 있어요. 예를 들어 1~3마디를 복사하고 5마디에서
                ‘붙여넣기’를 누르면 5~7마디에 순서대로 적용돼요.
              </p>
              <p>
                떨어진 마디를 골라도 번호가 작은 순서로 복사돼요. 붙여넣을 때 같은 개수의 마디를 직접
                골라도 돼요. 남은 구간이 짧으면 시작 마디를 앞당기세요. 한 번에 붙여넣은 설정은 실행 취소
                한 번으로 되돌릴 수 있어요.
              </p>
              <h3>구간 반복 붙여넣기</h3>
              <p>
                여러 마디를 복사한 뒤 붙여넣을 첫 마디를 누르고 ‘끝 마디’를 늘리세요. ‘반복 붙여넣기’를
                누르면 선택한 구간 끝까지 순서대로 반복돼요. 1~2마디를 4~8마디에 붙이면 1, 2, 1, 2, 1
                순서로 적용돼요.
              </p>
              <p>
                Shift로 구간을 고르거나 ‘여러 마디 선택’에서 복사한 마디보다 많이 골라도 돼요. 떨어진
                마디를 고르면 선택한 마디에만 번호순으로 반복돼요.
              </p>
              <h3>한 마디 설정을 여러 마디에 붙여넣기</h3>
              <p>
                설정을 복사한 후 ‘여러 마디 선택’을 누르세요. 원하는 마디 번호를 차례로 누르고, 선택한
                개수와 복사한 설정을 확인한 뒤 ‘붙여넣기’를 누르세요. 선택한 번호를 다시 누르면 해당
                마디가 빠져요. 실행 취소 한 번으로 모두 되돌릴 수 있어요.
              </p>
              <p>
                구간을 고르려면 첫 번호를 누른 뒤 Shift를 누른 채 마지막 번호를 클릭하세요. ‘전체
                선택’으로 모든 마디를 고르거나 ‘선택 해제’로 다시 고를 수 있어요. ‘취소’ 또는 Esc로
                선택을 끝내면 설정은 바뀌지 않아요.
              </p>
              <h3>반주 패턴</h3>
              <p>
                ‘전체 기본’에서 곡의 기본 반주를 정하세요. 마디 번호를 누른 뒤 코드, 베이스, 드럼 패턴을
                고르면 그 마디에서만 바뀌어요.
              </p>
              <p>
                마디별 메뉴에서 ‘기본’이 붙은 첫 항목을 고르면 해당 파트가 전체 기본값을 다시 따라가요.
                코드나 베이스를 한 마디만 빼려면 ‘쉬기’를 선택하세요. ‘마디 듣기’로 멜로디와 반주를 함께
                확인하세요.
              </p>
              <p>
                정지 중에는 선택한 마디 또는 코드부터 최대 4박까지 해당 파트만 들려줘요. 패턴 옆 재생
                버튼으로 다시 듣거나 멈출 수 있어요. 재생 중에 바꾸면 다른 파트는 계속 연주돼요. MIDI에는
                패턴대로 연주한 음표가 기록돼요.
              </p>
              <h3>드럼</h3>
              <p>
                드럼 패턴을 끈 상태에서 키트를 바꾸면 예시 리듬만 들려줘요. 코드가 바뀌어도 한 마디
                단위로 리듬이 이어져요. 드럼 키트로 음색을 바꾸고, 옆의 슬라이더로 볼륨을 조절하세요.
                ‘사용 안 함’을 고르면 드럼이 빠져요.
              </p>
              <p>
                정지 중에는 선택한 리듬 한 마디를 따로 들을 수 있어요. 리듬 표에서 색이 진할수록 강하게
                치는 음이에요. 셔플과 스윙은 한 박에 세 칸, 나머지는 네 칸으로 표시해요. MIDI에는 드럼을
                10번 채널의 별도 트랙에 담아요.
              </p>
              <h3>단축키</h3>
              <p>
                Space 재생·정지　 Home 처음으로　 ← → 코드 선택
                <br />S 반으로 분할　 Delete 삭제　 Ctrl+S 저장
                <br />
                Ctrl+Z 실행 취소　 Ctrl+Y 다시 실행　 Esc 닫기
              </p>
              <details>
                <summary>악기 음원 · TimGM6mb</summary>
                <p>Tim Brechbill과 David Bolton의 TimGM6mb 사운드폰트를 원본 그대로 포함했어요.</p>
                <a download="TimGM6mb.sf2" href={player.bankUrl}>
                  사운드폰트 원본 저장
                </a>
                <pre>{bankLicense}</pre>
              </details>
              <details>
                <summary>오픈소스와 글꼴 라이선스</summary>
                <pre>{licenses}</pre>
              </details>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
