import { DRUM, CLICK, drumsOf, drumProgram } from './drums.js'
import { arrangedDrums, hasDrums } from './bars.js'
import { SoundBank } from './soundfont.js'
import { instrumentsOf } from './instruments.js'
import { mixAt, voicedNotes } from './mix.js'
import { writeMidi, parseMidi } from 'midi-file'
import MidiModule from '@tonejs/midi'
import { accompaniment } from './accompaniment.js'
import { lengthOf, noteEnd, timed, pc } from './harmony.js'
const { Midi } = MidiModule

const rhythm = (s, smooth, track, start, end) =>
  track === DRUM ? arrangedDrums(s, start, end) : accompaniment(s, smooth, track, start, end)
export function events(s, smooth, click = false, start = 0, until = Infinity) {
  const end = Math.min(until, Math.max(lengthOf(s.cs), noteEnd(s.notes)))
  const list = []
  for (const n of s.notes) {
    if (n.t < end && n.t + n.d > start) list.push({ ...n, track: 0 })
  }
  for (const track of [1, 2, DRUM]) {
    for (const n of rhythm(s, smooth, track, start, end)) list.push(n)
  }
  if (click)
    for (let t = Math.ceil(start); t < end; t++)
      list.push({ t, p: t % 4 ? 84 : 91, d: 0.08, v: 1, track: CLICK })
  return list.sort((a, b) => a.t - b.t)
}
// On a shared MIDI channel one note-off also silences the other part's
// unison. Keep distinct attacks and sustain through the longer note.
function mergeUnisons(track) {
  const previous = new Map()
  track.notes = track.notes.filter((note) => {
    const last = previous.get(note.midi)
    if (last && last.ticks + last.durationTicks > note.ticks) {
      if (last.ticks === note.ticks) {
        last.durationTicks = Math.max(last.durationTicks, note.durationTicks)
        last.velocity = Math.max(last.velocity, note.velocity)
        return false
      }
      note.durationTicks = Math.max(note.durationTicks, last.ticks + last.durationTicks - note.ticks)
      last.durationTicks = Math.max(1, note.ticks - last.ticks - 1)
    }
    previous.set(note.midi, note)
    return true
  })
}
// @tonejs/midi only writes one program per track. Insert the actual GM
// programs and channel volumes between releases and attacks on each downbeat.
function writeMix(data, s) {
  const count = Math.ceil(Math.max(lengthOf(s.cs), noteEnd(s.notes)) / 4)
  const bars = Array.from({ length: count }, (_, i) => mixAt(s, i))
  for (const [index, track] of data.tracks.entries()) {
    const channel = track.find((e) => e.type === 'programChange')?.channel
    if (channel == null) continue
    const part = channel === 9 ? DRUM : channel
    let tick = 0
    const items = []
    for (const e of track) {
      tick += e.deltaTime
      if (e.type === 'programChange' || e.type === 'endOfTrack') continue
      items.push({ tick, order: e.type === 'noteOn' ? 2 : 0, e })
    }
    let previousId, previousLevel
    for (const [i, { ids, volumes }] of bars.entries()) {
      const at = i * 4 * data.header.ticksPerBeat
      const programNumber = ids[part],
        value = Math.round(volumes[part] * 127)
      if (programNumber !== previousId)
        items.push({ tick: at, order: 1, e: { type: 'programChange', channel, programNumber } })
      if (value !== previousLevel)
        items.push({ tick: at, order: 1, e: { type: 'controller', channel, controllerType: 7, value } })
      previousId = programNumber
      previousLevel = value
    }
    items.sort((a, b) => a.tick - b.tick || a.order - b.order)
    let last = 0
    data.tracks[index] = items.map(({ tick, e }) => {
      const deltaTime = tick - last
      last = tick
      return { ...e, deltaTime }
    })
    data.tracks[index].push({ type: 'endOfTrack', meta: true, deltaTime: Math.max(0, tick - last) })
  }
}
export function encode(s, smooth, bass, melody, includeDrums = true) {
  const midi = new Midi()
  midi.header.setTempo(s.bpm)
  midi.header.timeSignatures = [{ ticks: 0, timeSignature: [4, 4] }]
  const tracks = []
  for (const i of [0, 1, 2]) {
    if ((i === 0 && !melody) || (i === 2 && bass !== 'separate')) continue
    const track = midi.addTrack()
    track.name = ['Melody', 'Chords', 'Bass'][i]
    track.channel = i
    track.instrument.number = instrumentsOf(s)[i]
    tracks[i] = track
  }
  if (bass === 'merge') tracks[2] = tracks[1]
  if (includeDrums && hasDrums(s)) {
    const track = midi.addTrack()
    track.name = 'Drums'
    track.channel = 9
    track.instrument.number = drumsOf(s).kit
    tracks[DRUM] = track
  }
  const ppq = midi.header.ppq
  for (const n of voicedNotes(s, events(s, smooth), bass === 'merge'))
    tracks[n.track]?.addNote({
      midi: n.p,
      ticks: Math.round(n.t * ppq),
      durationTicks: Math.max(1, Math.round((n.t + n.d) * ppq) - Math.round(n.t * ppq)),
      velocity: n.v,
    })
  if (bass === 'merge') mergeUnisons(tracks[1])
  // MIDI encodes sharps/flats as a signed count, shared by relative keys.
  const data = parseMidi(midi.toArray())
  writeMix(data, s)
  const meta = data.tracks[0],
    eot = meta.pop()
  let lastKey,
    lastTick = 0
  for (const c of timed(s.cs)) {
    const key = c.k ?? s.key
    if (lastKey === key) continue
    const tick = Math.round(c.t * ppq)
    meta.push({
      type: 'keySignature',
      meta: true,
      deltaTime: tick - lastTick,
      key: [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5][pc(key + (s.minor ? 3 : 0))],
      scale: +s.minor,
    })
    lastKey = key
    lastTick = tick
  }
  meta.push(eot)
  return Uint8Array.from(writeMidi(data))
}
export function decode(data) {
  // Import a melody as one continuous voice even when its MIDI program
  // changes. Otherwise the MIDI parser splits that channel into fragments.
  if (data instanceof ArrayBuffer) data = new Uint8Array(data)
  const input = parseMidi(data)
  let changed = false
  for (const track of input.tracks) {
    const first = new Map()
    for (const e of track)
      if (e.type === 'programChange') {
        if (!first.has(e.channel)) first.set(e.channel, e.programNumber)
        else if (first.get(e.channel) !== e.programNumber) {
          e.programNumber = first.get(e.channel)
          changed = true
        }
      }
  }
  const midi = new Midi(changed ? Uint8Array.from(writeMidi(input)) : data),
    ppq = midi.header.ppq
  const tracks = midi.tracks
    .filter((t) => t.notes.length && !t.instrument.percussion)
    .map((tr, i) => ({
      name: tr.name || '트랙 ' + (i + 1),
      notes: tr.notes
        .map((n) => ({ p: n.midi, t: n.ticks / ppq, d: n.durationTicks / ppq, v: n.velocity }))
        .sort((a, b) => a.t - b.t),
    }))
  if (!tracks.length) throw Error('멜로디가 있는 MIDI 트랙을 찾을 수 없습니다.')
  const sig = midi.header.keySignatures[0]
  const minor = sig?.scale === 'minor'
  const key = pc(
    ({
      Cb: 11,
      Gb: 6,
      Db: 1,
      Ab: 8,
      Eb: 3,
      Bb: 10,
      F: 5,
      C: 0,
      G: 7,
      D: 2,
      A: 9,
      E: 4,
      B: 11,
      'F#': 6,
      'C#': 1,
    }[sig?.key] ?? 0) - (minor ? 3 : 0),
  )
  return {
    tracks,
    key: Math.max(0, key),
    minor: sig?.scale === 'minor',
    bpm: Math.max(20, Math.min(320, Math.round(midi.header.tempos[0]?.bpm || 120))),
  }
}

// A short look-ahead queue keeps the play cursor and Web Audio clock together.
export class Player {
  voices = new Set()
  constructor(bankUrl) {
    this.bankUrl = bankUrl
  }
  setVolume(project, track) {
    if (!this.master) return
    if (this.automate) this.automate(project, track)
    else
      this.gains[track].gain.setTargetAtTime(
        mixAt(project, this.auditionBar).volumes[track],
        this.ctx.currentTime,
        0.01,
      )
  }
  bus(i) {
    const g = this.ctx.createGain()
    g.gain.value = this.volume[i]
    g.connect(this.master)
    return g
  }
  fade(gain) {
    const now = gain.context.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setTargetAtTime(0, now, 0.009)
    setTimeout(() => {
      // The audio clock can stall while the cleanup timer keeps running.
      // A disconnected node may never render the rest of its fade.
      gain.gain.cancelScheduledValues(0)
      gain.gain.value = 0
      gain.disconnect()
    }, 90)
  }
  release(voice) {
    const now = this.ctx.currentTime
    const time = voice.at > now ? now : now + 0.065
    for (const source of voice.sources) source.stop(time)
    this.voices.delete(voice)
  }
  stop() {
    clearInterval(this.timer)
    this.changePattern = null
    this.automate = null
    if (this.endSolo) {
      this.endSolo()
      this.endSolo = null
    }
    if (this.master) {
      this.fade(this.master)
      for (const voice of this.voices) this.release(voice)
      this.master = null
      this.gains = null
    }
  }
  note(n, at, duration) {
    const ctx = this.ctx
    if (n.track === CLICK) {
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      osc.frequency.value = 440 * 2 ** ((n.p - 69) / 12)
      env.gain.setValueAtTime(0.16, at)
      env.gain.exponentialRampToValueAtTime(0.00001, at + duration)
      osc.connect(env).connect(this.gains[CLICK])
      osc.start(at)
      osc.stop(at + duration)
      return
    }
    if (n.track === DRUM) duration = n.p === 46 ? Math.min(0.36, duration) : n.p === 36 ? 0.14 : 0.09
    const program = n.program ?? this.instruments[n.track]
    const sources = this.bank.play(
      ctx,
      this.gains[n.track],
      n.track === DRUM ? drumProgram(program) : program,
      n,
      at,
      duration,
    )
    const voice = { n, at, end: at + duration, sources }
    this.voices.add(voice)
    let left = sources.length
    for (const src of sources)
      src.onended = () => {
        if (--left === 0) this.voices.delete(voice)
      }
  }
  audition(pitches, track, project, bar, duration = 0.27) {
    const ctx = this.setup(project, bar)
    for (const p of pitches)
      this.note({ track, p, v: [0.82, 0.58, 0.74, 0.9][track] }, ctx.currentTime, duration)
    const gain = this.master
    setTimeout(
      () => {
        if (this.master === gain) this.stop()
      },
      (duration + 0.8) * 1000,
    )
  }
  auditionPattern(s, track, index, smooth, onEnd, bar = null) {
    // The global controls audition their defaults, independent of overrides.
    if (bar == null) s = { ...s, barPatterns: undefined }
    const from = bar != null ? bar * 4 : track === DRUM ? 0 : lengthOf(s.cs.slice(0, index))
    const until = track === DRUM ? from + 4 : Math.min(from + 4, lengthOf(s.cs))
    const notes = rhythm(s, smooth, track, from, until)
    const ctx = this.setup(s, bar)
    this.endSolo = onEnd
    const start = ctx.currentTime + 0.015,
      beat = 60 / s.bpm
    for (const n of notes) {
      const at = Math.max(from, n.t)
      const duration = (Math.min(n.t + n.d, until) - at) * beat
      this.note(n, start + (at - from) * beat, duration)
    }
    const gain = this.master
    setTimeout(
      () => {
        if (this.master === gain) this.stop()
      },
      (until - from) * beat * 1000 + 260,
    )
    return () => (ctx.currentTime - start) / beat
  }
  setup(s, bar) {
    this.stop()
    const ctx = (this.ctx ??= new AudioContext())
    ctx.resume()
    if (!this.bank) {
      const binary = atob(this.bankUrl.slice(this.bankUrl.indexOf(',') + 1))
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
      this.bank = new SoundBank(bytes.buffer)
    }
    const mix = mixAt(s, bar)
    this.instruments = mix.ids
    this.volume = [...mix.volumes, 0.45]
    this.auditionBar = bar
    this.master = ctx.createGain()
    this.master.connect(ctx.destination)
    this.gains = this.volume.map((_, i) => this.bus(i))
    return ctx
  }
  play(s, start, end, { smooth, click, loop, rotation }, cursor, done) {
    if (loop && !(((end - start) * 60) / s.bpm >= 0.001)) throw new RangeError('Invalid loop duration')
    const ctx = this.setup(s, Math.floor(start / 4))
    this.end = end
    const beat = 60 / s.bpm
    // Notes and gain changes for the next pass are needed before the visible
    // cursor wraps. Both must resolve to the same arrangement on the audio clock.
    const passes = new Map()
    const passAt = (index) => {
      if (!passes.has(index)) {
        const song = index ? rotation(index) : s
        const tracks = this.volume.map(() => [])
        for (const n of voicedNotes(song, events(song, smooth, click, start, end))) {
          if (n.t < end && (n.track === DRUM ? n.t >= start : n.t + n.d > start)) tracks[n.track].push(n)
        }
        passes.set(index, { song, tracks })
      }
      return passes.get(index)
    }
    const queues = passAt(0).tracks.map((notes) => ({ notes, index: 0, cycle: 0 }))
    const initial = ctx.currentTime + 0.04
    let origin = initial,
      cycle = 0
    const period = (end - start) * beat
    // One gain automation per bar, including bars without note attacks.
    // Schedule just ahead of the boundary on the same clock as the notes.
    let project = s
    const firstBar = Math.floor(start / 4)
    const nextBar = this.volume.map(() => ({ bar: firstBar + 1, cycle: 0 }))
    // Both queues look through the loop seam. The next downbeat must already
    // be on the audio clock before the UI timer notices the wrap.
    const cycleStart = (i) => initial + i * period
    function syncCycle(now) {
      if (loop && now >= origin + period) {
        cycle = Math.floor((now - initial) / period)
        origin = cycleStart(cycle)
        if (rotation) for (const index of passes.keys()) if (index < cycle) passes.delete(index)
      }
    }
    const levels = (track, now, refresh = false) => {
      const param = this.gains[track].gain
      const position = start + Math.max(0, now - origin) / beat
      const next = nextBar[track]
      if (refresh || next.cycle < cycle) {
        const bar = Math.floor(position / 4)
        next.bar = bar + 1
        next.cycle = cycle
        param.cancelScheduledValues(now)
        this.volume[track] = mixAt(rotation ? passAt(cycle).song : project, bar).volumes[track]
        param.setTargetAtTime(this.volume[track], now, 0.006)
      }
      while (true) {
        if (next.bar * 4 >= end) {
          if (!loop) break
          next.bar = firstBar
          next.cycle++
        }
        const at = cycleStart(next.cycle) + Math.max(0, next.bar * 4 - start) * beat
        if (at > now + 0.14) break
        const v = mixAt(rotation ? passAt(next.cycle).song : project, next.bar++).volumes[track]
        if (v !== this.volume[track]) {
          // Finish the short fade by the downbeat so a muted kick cannot leak through.
          param.setTargetAtTime(v, Math.max(now, at - 0.008), 0.0015)
          param.setValueAtTime(v, Math.max(now, at))
        }
        this.volume[track] = v
      }
    }
    this.automate = (updated, track) => {
      project = updated
      syncCycle(ctx.currentTime)
      levels(track, ctx.currentTime, true)
    }
    const schedule = (queue, now, track) => {
      if (queue.cycle < cycle) {
        queue.cycle = cycle
        queue.index = 0
        if (rotation) queue.notes = passAt(cycle).tracks[track]
      }
      while (rotation || queue.notes.length) {
        if (queue.index === queue.notes.length) {
          if (!loop || cycleStart(queue.cycle + 1) > now + 0.14) break
          queue.cycle++
          queue.index = 0
          if (rotation) queue.notes = passAt(queue.cycle).tracks[track]
          continue
        }
        const n = queue.notes[queue.index]
        const base = cycleStart(queue.cycle)
        const at = base + (Math.max(n.t, start) - start) * beat
        if (at > now + 0.14) break
        const time = Math.max(now, at)
        const duration = base + (Math.min(end, n.t + n.d) - start) * beat - time
        if (duration > 0.001) this.note(n, time, duration)
        queue.index++
      }
    }
    // Rebuild just this track and resume at the common audio clock. Keep the
    // full interval for subsequent loops, including a partial first chord.
    this.changePattern = (updated, track, bar = null) => {
      project = updated
      const raw =
        track === 0
          ? project.notes.filter((n) => n.t < end && n.t + n.d > start).map((n) => ({ ...n, track }))
          : rhythm(project, smooth, track, start, end)
      const notes = voicedNotes(project, raw)
      syncCycle(ctx.currentTime)
      const position = start + (ctx.currentTime - origin) / beat
      // Editing a distant bar must not sound the currently held chord again.
      // Reuse scheduled attacks when the affected interval is outside the queue.
      const distant = (b) => {
        const horizon = position + 0.14 / beat
        if (loop && horizon >= end && b * 4 <= start + horizon - end) return false
        return b * 4 > horizon || (b + 1) * 4 <= position
      }
      if (bar != null && (Array.isArray(bar) ? bar.every(distant) : distant(bar))) {
        const q = queues[track]
        // A queue can already point at the next pass. Preserve its scheduled
        // attacks when the edited bars lie outside the look-ahead window.
        const at = q.cycle > cycle ? start - 1e-8 : position
        const horizon = Math.max(at - 1e-8, q.notes[q.index - 1]?.t ?? -Infinity)
        let index = 0
        while (index < notes.length && notes[index].t <= horizon) index++
        const held = (list, count) => list.slice(0, count).filter((n) => n.t + n.d > at)
        const before = held(q.notes, q.index),
          after = held(notes, index)
        if (
          before.length === after.length &&
          before.every(
            (n, i) =>
              n.t === after[i].t &&
              n.d === after[i].d &&
              n.p === after[i].p &&
              n.program === after[i].program,
          )
        ) {
          queues[track] = { notes, index, cycle: q.cycle }
          schedule(queues[track], ctx.currentTime, track)
          return
        }
      }
      this.fade(this.gains[track])
      this.volume[track] = mixAt(project, Math.floor(Math.max(start, position) / 4)).volumes[track]
      this.gains[track] = this.bus(track)
      levels(track, ctx.currentTime, true)
      for (const voice of this.voices) if (voice.n.track === track) this.release(voice)
      // Do not re-trigger a drum hit that has already passed on live switches.
      let index = 0
      if (track === DRUM) {
        while (index < notes.length && notes[index].t < position) index++
      }
      queues[track] = { notes, index, cycle }
      schedule(queues[track], ctx.currentTime, track)
    }
    const tick = () => {
      const now = ctx.currentTime
      if (!loop && now >= origin + period) {
        this.stop()
        done()
        return
      }
      syncCycle(now)
      if (rotation && cycleStart(cycle + 1) <= now + 0.4) passAt(cycle + 1)
      cursor(start + Math.max(0, now - origin) / beat, cycle, rotation ? passAt(cycle).song : project)
      for (let track = 0; track <= DRUM; track++) levels(track, now)
      queues.forEach((q, track) => schedule(q, now, track))
    }
    this.timer = setInterval(tick, 22)
    tick()
  }
}
