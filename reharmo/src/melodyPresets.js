import { lengthOf, pc, timed, tones } from './harmony.js'

// Rhythm in beats and a relative pitch contour. The actual pitches come from
// the chord active at each onset, with a two-bar question and answer.
export const melodyStyles = [
  {
    id: 'ballad',
    name: '서정적인 발라드',
    hint: '긴 호흡과 부드러운 연결',
    gate: 0.94,
    beats: [
      [0, 1.5, 2, 3],
      [0, 1, 1.5, 2.5],
    ],
    shape: [-3, 1, 4, 2, 5, 1, -2, -4],
  },
  {
    id: 'pop',
    name: '팝 리프',
    hint: '짧은 반복과 엇박',
    gate: 0.76,
    beats: [
      [0, 0.5, 1.5, 2, 2.5, 3.5],
      [0, 0.5, 1.5, 2.5, 3],
    ],
    shape: [0, 0, 4, 2, 0, -3, 0, 0, 5, 4, 1],
  },
  {
    id: 'wave',
    name: '물결 아르페지오',
    hint: '8분음표로 오르내리는 선율',
    gate: 0.86,
    beats: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]],
    shape: [-5, -1, 3, 7, 4, 0, -3, 1],
  },
  {
    id: 'swing',
    name: '재즈 스윙',
    hint: '길고 짧은 셋잇단 리듬',
    gate: 0.82,
    beats: [
      [0, 2 / 3, 1, 5 / 3, 2, 8 / 3, 3],
      [0, 2 / 3, 1, 2, 8 / 3, 3, 11 / 3],
    ],
    shape: [-1, 3, 5, 2, -2, 1, 4, 6, 2, 0, -4, -1, 2, -2],
  },
  {
    id: 'funk',
    name: '펑크 싱코페이션',
    hint: '짧게 끊는 16비트 악센트',
    gate: 0.53,
    beats: [
      [0, 0.75, 1.5, 1.75, 2.5, 3.25],
      [0, 0.75, 1, 1.75, 2.5, 3, 3.75],
    ],
    shape: [-3, 2, -1, -1, 5, 2, -3, 2, 0, 4, 0, 0, -3],
  },
  {
    id: 'lift',
    name: '상승 프레이즈',
    hint: '낮게 시작해 고음으로 마무리',
    gate: 0.9,
    beats: [
      [0, 1, 1.5, 2, 3],
      [0, 1, 2, 2.5, 3],
    ],
    shape: [-7, -4, -1, 1, 4, 1, 4, 7, 4, 8],
  },
]

const eps = 1e-8
function chordPitch(c, target, previous, cadence) {
  let best,
    score = Infinity
  for (const interval of tones[c.q]) {
    const pitchClass = pc(c.r + interval)
    for (let p = 60 + pitchClass; p <= 84; p += 12) {
      const leap = previous == null ? 0 : Math.abs(previous - p)
      const cost =
        Math.abs(target - p) + Math.max(0, leap - 7) * 0.95 + (cadence && interval !== 0 ? 3 : 0)
      if (cost < score) {
        score = cost
        best = p
      }
    }
  }
  return best
}

export function melodyTake(song, style, fromBar, lastBar, selected = null) {
  const from = fromBar * 4,
    end = Math.min(lengthOf(song.cs), (lastBar + 1) * 4)
  if (from < 0 || end <= from) return null
  const mask = selected && new Set(selected)
  const generated = []
  let previous
  const center = 69 + pc((song.key ?? 0) + 6) - 6
  for (const c of timed(song.cs)) {
    if (c.t >= end) break
    const until = Math.min(c.t + c.d, end)
    for (let t = Math.max(c.t, from); t < until - eps;) {
      const base = Math.floor(t / 4 + eps) * 4
      const bar = (base - from) / 4
      const stop = Math.min(until, base + 4)
      if (mask && !mask.has(base / 4)) {
        t = stop
        previous = undefined
        continue
      }
      const part = bar % style.beats.length
      const beats = style.beats[part]
      const offset = part ? style.beats[0].length : 0
      // A split chord can start between attacks. Give it its own attack
      // without stretching the rest of the bar or leaking past its end.
      const hits = [t, ...beats.map((b) => base + b).filter((b) => b > t + 0.12 && b < stop - eps)]
      for (const [i, at] of hits.entries()) {
        const next = hits[i + 1] ?? stop
        const cadence = next >= end - eps
        const slot = beats.findLastIndex((b) => base + b <= at + eps)
        const contour = style.shape[offset + Math.max(0, slot)]
        const p = chordPitch(c, center + contour + [0, 1, 3, 0][bar % 4], previous, cadence)
        const d = (next - at) * (cadence ? 0.97 : style.gate)
        const v = i === 0 ? 0.86 : at % 1 < eps ? 0.78 : 0.67
        generated.push({ t: at, d, p, v })
        previous = p
      }
      t = stop
    }
  }
  // Keep both tails of a held note that spans the replacement region.
  const keep = []
  let replaced = 0
  for (const n of song.notes) {
    const finish = n.t + n.d
    if (finish <= from || n.t >= end) keep.push(n)
    else {
      let left = n.t
      if (mask) {
        // Cut only the selected bars from a sustained note, preserving gaps.
        for (
          let bar = Math.max(fromBar, Math.floor(n.t / 4));
          bar <= lastBar && bar * 4 < finish;
          bar++
        ) {
          if (!mask.has(bar)) continue
          if (left < bar * 4) keep.push({ ...n, t: left, d: bar * 4 - left })
          left = Math.min(end, (bar + 1) * 4)
        }
        if (left === n.t) {
          keep.push(n)
          continue
        }
      } else {
        if (left < from) keep.push({ ...n, d: from - left })
        left = end
      }
      replaced++
      if (finish > left) keep.push({ ...n, t: left, d: finish - left })
    }
  }
  const notes = keep.concat(generated).sort((a, b) => a.t - b.t || a.p - b.p)
  return { from, end, generated, replaced, project: { ...song, notes, edited: true } }
}
