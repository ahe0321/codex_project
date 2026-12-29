import { bassNote, pc, timed, tones, voicings } from './harmony.js'

// These IDs are part of the phrase file format. Keep the sustained sound for older saves.
export const chordPatterns = [
  ['hold', '기본 화음', '코드가 끝날 때까지 화음을 유지해요.'],
  ['pulse', '4비트 화음', '매 박에 짧게 화음을 연주해요.'],
  ['sync', '싱코페이션', '약박을 강조하고 다음 강박을 앞당겨 연주해요.'],
  ['arpUp', '상행 아르페지오', '낮은 음부터 8분음표로 한 음씩 올라가요.'],
  ['arpDown', '하행 아르페지오', '높은 음부터 8분음표로 한 음씩 내려와요.'],
  ['arpWave', '왕복 아르페지오', '8분음표로 올라갔다 내려와요.'],
  ['arpFast', '16분 아르페지오', '빠른 16분음표로 오르내려요.'],
  ['broken', '분산 화음', '낮은 음과 나머지 화음을 번갈아 연주해요.'],
  ['strumDown', '다운 스트로크', '매 박마다 낮은 줄부터 차례로 쓸어 내려요.'],
  ['strumBoth', '다운·업 스트로크', '8분음표로 다운과 업을 번갈아 연주해요.'],
  ['strumPop', '팝 스트로크', '다운과 업 사이에 쉼과 강세를 넣어요.'],
  ['strumMute', '뮤트 스트로크', '짧게 끊는 스트로크로 리듬을 강조해요.'],
]
export const bassPatterns = [
  ['hold', '기본 베이스', '지정된 베이스음을 코드 끝까지 유지해요.'],
  ['half', '2비트 베이스', '두 박마다 한 번씩 연주해요.'],
  ['quarter', '4비트 베이스', '한 박씩 일정하게 받쳐 줘요.'],
  ['eighth', '8비트 베이스', '8분음표로 강약을 번갈아 연주해요.'],
  ['octave', '옥타브', '낮은 베이스음과 한 옥타브 위의 음을 오가요.'],
  ['fifth', '루트·5도', '베이스음과 화음의 5도음을 번갈아 연주해요.'],
  ['arpUp', '상행 아르페지오', '베이스음에서 시작해 코드 구성음을 따라 올라가요.'],
  ['arpWave', '왕복 아르페지오', '코드 구성음을 8분음표로 오르내려요.'],
  ['walking', '워킹 베이스', '코드 구성음을 거쳐 다음 베이스음에 반음으로 접근해요.'],
  ['sync', '싱코페이션', '엇박에 옥타브와 5도음을 섞어 연주해요.'],
  ['gallop', '갤럽 베이스', '한 박을 8분음표 하나와 16분음표 두 개로 나눠요.'],
  ['double', '더블 스톱 스트로크', '저음과 위쪽 화음을 두 줄씩 짧게 쓸어 연주해요.'],
]
export const defaults = { chord: 'hold', bass: 'hold' }
export const validPatterns = (value) =>
  value != null &&
  chordPatterns.some(([id]) => id === value.chord) &&
  bassPatterns.some(([id]) => id === value.bass)
export const patternsOf = (s) => (validPatterns(s.accompaniment) ? s.accompaniment : defaults)
const accent = [1, 0.72, 0.86, 0.74, 0.96, 0.7, 0.86, 0.77]
const cycle = (notes, i) => notes[i % notes.length]
function wave(notes, i) {
  const top = notes.length - 1
  return notes[top - Math.abs((i % (top * 2)) - top)]
}

// All offsets are in quarter-note beats. Never let an attack or a note-off
// cross the chord boundary, even on fractional lengths created by splitting.
function forChord(c, notes, next, track, id, bpm) {
  const result = []
  const add = (offset, p, duration, v) => {
    const d = Math.min(duration, c.d - offset)
    if (d > 0) result.push({ t: c.t + offset, p, d, v, track })
  }
  const every = (step, fn) => {
    for (let i = 0; i * step < c.d; i++) fn(i * step, i)
  }
  const strike = (at, pitches, duration, velocity, direction = 0) => {
    if (at >= c.d) return
    const span = Math.min(duration, c.d - at)
    // A spread of about 16 ms per string, tightened on very short beats.
    const spread = Math.min((0.016 * bpm) / 60, (span * 0.38) / Math.max(1, pitches.length - 1))
    const ordered = direction < 0 ? [...pitches].reverse() : pitches
    ordered.forEach((p, j) => {
      const offset = direction ? j * spread : 0
      add(at + offset, p, span - offset, velocity * (direction ? 1 - j * 0.045 : 1))
    })
  }
  if (track === 1) {
    if (id === 'hold') strike(0, notes, c.d, 0.58)
    if (id === 'pulse') every(1, (t, i) => strike(t, notes, 0.73, i % 2 ? 0.5 : 0.61))
    if (id === 'sync')
      every(4, (t) => {
        for (const [offset, d, v] of [
          [0, 0.58, 0.6],
          [0.75, 0.22, 0.45],
          [1.5, 0.82, 0.66],
          [2.75, 0.42, 0.48],
          [3.5, 0.38, 0.58],
        ]) {
          strike(t + offset, notes, d, v)
        }
      })
    if (id.startsWith('arp')) {
      const step = id === 'arpFast' ? 0.25 : 0.5
      every(step, (t, i) => {
        const pitch =
          id === 'arpUp'
            ? cycle(notes, i)
            : id === 'arpDown'
              ? notes[notes.length - 1 - (i % notes.length)]
              : wave(notes, i)
        add(t, pitch, step * 0.96, cycle(accent, i) * 0.88)
      })
    }
    if (id === 'broken')
      every(0.5, (t, i) => {
        if (i % 2 === 0) add(t, notes[0], 0.44, 0.63)
        else strike(t, notes.slice(1), 0.44, i % 4 === 1 ? 0.64 : 0.56)
      })
    if (id === 'strumDown') every(1, (t, i) => strike(t, notes, 0.94, i % 2 ? 0.57 : 0.7, 1))
    if (id === 'strumBoth')
      every(0.5, (t, i) => strike(t, notes, 0.46, 0.69 * cycle(accent, i), i % 2 ? -1 : 1))
    if (id === 'strumPop')
      every(0.5, (t, i) => {
        const direction = cycle([1, 0, 1, -1, 0, -1, 1, -1], i)
        if (direction)
          strike(
            t,
            notes,
            i % 8 === 0 || i % 8 === 3 ? 0.94 : 0.45,
            direction === 1 ? 0.68 : 0.51,
            direction,
          )
      })
    if (id === 'strumMute')
      every(0.5, (t, i) => strike(t, notes, 0.19, 0.7 * cycle(accent, i), i % 2 ? -1 : 1))
  } else {
    const root = bassNote(c)
    const third = tones[c.q][1],
      fifth = tones[c.q][2]
    const above = (interval) => root + (pc(c.r + interval - root) || 12)
    const chordTones = [...new Set([root, ...tones[c.q].map(above), root + 12])].sort((a, b) => a - b)
    const partner = above(fifth) === root + 12 ? above(0) : above(fifth)
    if (id === 'hold') add(0, root, c.d, 0.74)
    if (id === 'half' || id === 'quarter' || id === 'eighth') {
      const step = { half: 2, quarter: 1, eighth: 0.5 }[id]
      every(step, (t, i) => add(t, root, step * 0.86, 0.8 * cycle(accent, i)))
    }
    if (id === 'octave') every(0.5, (t, i) => add(t, root + (i % 2) * 12, 0.41, i % 2 ? 0.62 : 0.8))
    if (id === 'fifth') every(1, (t, i) => add(t, i % 2 ? partner : root, 0.87, i % 2 ? 0.68 : 0.79))
    if (id === 'arpUp' || id === 'arpWave')
      every(0.5, (t, i) => {
        add(
          t,
          id === 'arpUp' ? cycle(chordTones, i) : wave(chordTones, i),
          0.46,
          0.81 * cycle(accent, i),
        )
      })
    if (id === 'walking')
      every(1, (t, i) => {
        const path = [root, above(third), partner, root + 12]
        let p = cycle(path, i)
        if (next && i > 0 && t + 1 >= c.d) {
          const target = bassNote(next)
          p = target + (cycle(path, i - 1) > target ? 1 : -1)
        }
        add(t, p, 0.96, i % 2 ? 0.69 : 0.77)
      })
    if (id === 'sync')
      every(4, (t) => {
        for (const [offset, p, d, v] of [
          [0, root, 0.68, 0.82],
          [0.75, root, 0.2, 0.55],
          [1.5, root + 12, 0.4, 0.7],
          [2.25, partner, 0.4, 0.66],
          [3, root, 0.27, 0.77],
          [3.5, partner, 0.36, 0.6],
        ]) {
          add(t + offset, p, d, v)
        }
      })
    if (id === 'gallop')
      every(1, (t) => {
        add(t, root, 0.41, 0.79)
        add(t + 0.5, root, 0.19, 0.61)
        add(t + 0.75, root, 0.18, 0.66)
      })
    if (id === 'double')
      every(1, (t, i) => strike(t, [root, partner], 0.63, i % 2 ? 0.49 : 0.64, i % 2 ? -1 : 1))
  }
  return result
}

export function accompaniment(s, smooth, track, from = 0, until = Infinity) {
  const choice = patternsOf(s)
  const part = track === 1 ? 'chord' : 'bass'
  const patternAt = (t) => s.barPatterns?.[Math.floor(t / 4)]?.[part] ?? choice[part]
  const chords = timed(s.cs)
  const notes = track === 1 ? voicings(s.cs, smooth) : []
  const result = []
  for (const [i, c] of chords.entries()) {
    if (c.t >= until) break
    if (c.t + c.d <= from) continue
    // Cut a long chord only where this part actually changes pattern. This
    // preserves held notes and arpeggio phase across untouched bar lines.
    const end = c.t + c.d
    let start = c.t
    let id = patternAt(start)
    for (let boundary = (Math.floor(c.t / 4) + 1) * 4; ; boundary += 4) {
      const last = boundary >= end
      if (!last && patternAt(boundary) === id) continue
      const segment = { ...c, t: start, d: Math.min(boundary, end) - start }
      if (id !== 'off')
        for (const n of forChord(segment, notes[i], last ? chords[i + 1] : null, track, id, s.bpm)) {
          if (n.t < until && n.t + n.d > from) result.push(n)
        }
      if (last || boundary >= until) break
      start = boundary
      id = patternAt(start)
    }
  }
  return result
}

// Show the rhythm and stroke direction for a single four-beat chord.
export function patternExample(track, id) {
  const c = { r: 0, q: 'M7', d: 4, t: 0 }
  return forChord(c, [48, 52, 55, 59], { r: 5 }, track, id, 120)
}
