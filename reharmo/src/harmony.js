export const names = 'C D♭ D E♭ E F F♯ G A♭ A B♭ B'.split(' ')
export const tones = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  M7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  7: [0, 4, 7, 10],
  mM7: [0, 3, 7, 11],
  6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  add9: [0, 4, 7, 14],
  9: [0, 4, 7, 10, 14],
  M9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  aug: [0, 4, 8],
  '7♯5': [0, 4, 8, 10],
  '7(♭9)': [0, 4, 7, 10, 13],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  'm7♭5': [0, 3, 6, 10],
}
export const pc = (n) => ((n % 12) + 12) % 12
export const chord = (r, q = '', d = 4, b = null) => ({ r: pc(r), q, d, b: b == null ? null : pc(b) })
export const title = (c) => names[c.r] + c.q + (c.b == null || c.b === c.r ? '' : '/' + names[c.b])
export const shift = (c, n) => ({
  ...c,
  r: pc(c.r + n),
  b: c.b == null ? null : pc(c.b + n),
  ...(c.k == null ? {} : { k: pc(c.k + n) }),
})
export const base = (s) => pc(s.key + (s.minor ? 3 : 0))
const degrees = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII']
export const roman = (c, s) => degrees[pc(c.r - (c.k ?? s.key))] + c.q
export const role = (c, s) => {
  const x = pc(c.r - (c.k ?? s.key) - (s.minor ? 3 : 0))
  return [7, 11, 1].includes(x) || c.q.startsWith('7')
    ? 'pull'
    : [2, 5, 8, 10].includes(x)
      ? 'move'
      : 'rest'
}
export const roleName = { rest: '안정', move: '진행', pull: '긴장' }
export function timed(cs) {
  let t = 0
  return cs.map((c) => {
    const start = t
    t += c.d
    return { ...c, t: start }
  })
}
export const lengthOf = (cs) => cs.reduce((sum, c) => sum + c.d, 0)
export const noteEnd = (ns) => ns.reduce((end, n) => Math.max(end, n.t + n.d), 0)
export const barsOf = (ns) => Math.max(1, Math.ceil(noteEnd(ns) / 4))
export const patterns = [
  ['왕도 진행', '4536', '5M7 77 4m7 9m', '밝음과 아련함이 교차하는 J-POP 후렴에 잘 어울려요.'],
  ['투 파이브 순환', '2516', '2m7 77 0M7 9m7', '재즈 특유의 해결감이 돋보이는 시티팝 스타일이에요.'],
  ['팝 펑크 진행', '1564', '0 7 9m 5', '시원하게 뻗는 팝 록이나 밴드 사운드에 잘 어울려요.'],
  ['상승 진행', '4561', '5 7 9m 0', '베이스가 계단처럼 올라가다 밝은 화음으로 마무리돼요.'],
  ['코무로 진행', '6451', '9m 5 7 0', '어둡게 시작해 밝게 열려요. 빠른 댄스곡에 어울려요.'],
  [
    '마루사 진행',
    '43651',
    '5M7 47 9m7 7m7:2 07:2',
    '마지막 두 화음이 첫 코드로 이끄는 세련된 순환이에요.',
  ],
  ['서브도미넌트 마이너', '4–4m–1', '5 5m 0 0', '같은 근음에서 장조가 단조로 바뀌며 여운을 남겨요.'],
  ['쓰리 코드', '1451', '0 5 7 0', '세 가지 기본 화음으로 경쾌하고 담백한 흐름을 만들어요.'],
  ['순차 상승', '2345', '2m7 4m7 5M7 7', '후렴에 앞서 긴장감을 한 단계씩 높여 보세요.'],
  [
    '하행 베이스 캐논',
    '15634125',
    '0 7/11 9m 0/7 5 0/4 2m7 77',
    '베이스가 한 음씩 내려가며 선율을 부드럽게 받쳐 줘요.',
  ],
  ['마이너 팝', '6415', '9m 5 0 7', '단조로 시작해 감정이 풍부한 후렴을 만들어요.'],
  ['캐논 진행', '15634145', '0 7 9m 4m 5 0 5 7', '여덟 마디에 걸쳐 펼쳐지는 발라드에 잘 어울려요.'],
  ['순환 진행', '1625', '0 9m 2m 77', '복고풍의 편안한 도입부를 만들 수 있어요.'],
  ['안달루시아 진행', '6543', '9m 7 5 47', '하행하는 베이스와 강한 해결감으로 애절함을 더해요.'],
  ['모달 인터체인지', '♭6–♭7–1', '8 10 0 0', '같은 으뜸음의 단조에서 화음을 빌려 웅장하게 마쳐요.'],
].map(([name, num, formula, desc]) => ({
  name,
  num,
  desc,
  cs: formula.split(' ').map((str) => {
    const [token, d] = str.split(':'),
      [id, b] = token.split('/')
    // Each formula uses a single-digit pitch class or the explicit class 10.
    const root = id === '10' ? 10 : +id[0]
    return chord(root, id.slice(String(root).length), Number(d) || 4, b == null ? null : +b)
  }),
}))
export function repeat(cs, beats) {
  const out = []
  for (let i = 0; beats > 0; i++) {
    const c = cs[i % cs.length]
    out.push({ ...c, d: Math.min(c.d, beats) })
    beats -= c.d
  }
  return out
}
export function sample() {
  // An original eight-bar exercise. Each pair encodes pitch and length in beats.
  const phrases = [
    [
      [69, 1],
      [72, 0.5],
      [74, 0.5],
      [76, 1.5],
      [72, 0.5],
    ],
    [
      [71, 1],
      [69, 0.5],
      [67, 0.5],
      [65, 1],
      [67, 0.5],
      [69, 0.5],
    ],
    [
      [71, 0.75],
      [74, 0.75],
      [72, 0.5],
      [71, 1],
      [67, 1],
    ],
    [
      [69, 1.5],
      [72, 0.5],
      [76, 1.5],
    ],
    [
      [72, 0.5],
      [76, 1],
      [79, 0.5],
      [81, 1],
      [76, 0.5],
      [74, 0.5],
    ],
    [
      [77, 1],
      [74, 0.75],
      [72, 0.25],
      [71, 0.5],
      [74, 1.5],
    ],
    [
      [76, 0.5],
      [74, 0.5],
      [71, 1],
      [67, 0.5],
      [71, 0.5],
      [74, 1],
    ],
    [
      [72, 1.5],
      [71, 0.5],
      [69, 1.75],
    ],
  ]
  const notes = phrases.flatMap((bar, i) => {
    let t = i * 4
    return bar.map(([p, d]) => {
      const n = { p, t, d: d * 0.95, v: 0.82 }
      t += d
      return n
    })
  })
  return { key: 0, minor: false, bpm: 120, notes, cs: repeat(patterns[0].cs, 32), file: '' }
}
export function fit(n, c, d = n.d) {
  if (!c) return 'none'
  const x = pc(n.p - c.r),
    ts = tones[c.q].map(pc)
  if (ts.includes(x)) return 'tone'
  if (([2, 5, 9].includes(x) && !ts.includes(x - 1)) || (x === 10 && !ts.includes(11))) return 'tension'
  return d <= 0.52 ? 'brief' : 'clash'
}
const weights = { tone: 1, tension: 0.81, brief: 0.64, clash: 0.12 }
export function overlap(notes, start, end) {
  return notes.filter((n) => n.t < end && n.t + n.d > start)
}
// Sorted note onsets let us score sustained notes once per harmonic segment.
export function analyze(notes, cs, start = 0) {
  let points = 0,
    total = 0,
    hits = 0,
    first = 0
  for (const c of cs) {
    const end = start + c.d
    while (first < notes.length && notes[first].t + notes[first].d <= start) first++
    for (let j = first; j < notes.length && notes[j].t < end; j++) {
      const n = notes[j],
        d = Math.min(n.t + n.d, end) - Math.max(n.t, start)
      if (d <= 0) continue
      const kind = fit(n, c, d),
        w = d * (n.t % 2 < 0.1 ? 1.25 : 1)
      points += weights[kind] * w
      total += w
      if (kind === 'clash') hits++
    }
    start = end
  }
  return { score: total ? Math.round((points * 100) / total) : null, hits }
}
export function candidates(s, c) {
  const ns = overlap(s.notes, c.t, c.t + c.d)
  const k = pc((c.k ?? s.key) + (s.minor ? 3 : 0))
  return [
    '0',
    '2m',
    '4m',
    '5',
    '7',
    '9m',
    '0M7',
    '2m7',
    '4m7',
    '5M7',
    '77',
    '9m7',
    'Bm7♭5',
    '47',
    '97',
    'B7',
    '27',
    '5m',
    '07',
    '7sus4',
    '0add9',
    '2m9',
    '5M9',
    '9m9',
  ]
    .map((str) => {
      const a = { ...chord(parseInt(str[0], 16) + k, str.slice(1), c.d), k: c.k }
      return { a, ...analyze(ns, [a], c.t) }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 16)
}
export function voicings(cs, smooth = true) {
  let prev
  return cs.map((c) => {
    const root = 48 + c.r,
      raw = tones[c.q].map((x) => root + x)
    if (!smooth) return raw
    const options = []
    for (let i = 0; i < raw.length; i++) {
      const v = raw.map((p, j) => p + (j < i ? 12 : 0)).sort((a, b) => a - b)
      for (const delta of [-24, -12, 0, 12]) {
        const notes = v.map((p) => p + delta)
        if (notes[0] < 43 || notes.at(-1) > 79 || new Set(notes).size !== notes.length) continue
        const cost = notes.reduce(
          (sum, p, j) =>
            sum +
            Math.abs(
              p -
                (prev?.[Math.round((j * (prev.length - 1)) / (notes.length - 1))] ??
                  root + tones[c.q][j]),
            ) +
            0.16 * Math.abs(p - 60),
          0,
        )
        options.push({ notes, cost })
      }
    }
    prev = options.sort((a, b) => a.cost - b.cost)[0]?.notes ?? raw
    return prev
  })
}
export const bassNote = (c) => 36 + (c.b ?? c.r)
export function transpose(s, n, from = 0, withMelody = true) {
  const t = lengthOf(s.cs.slice(0, from))
  const notes = withMelody
    ? s.notes.map((a) => (a.t < t ? a : { ...a, p: Math.max(0, Math.min(127, a.p + n)) }))
    : s.notes
  const cs = s.cs.map((c, i) => (i < from ? c : { ...shift(c, n), k: pc((c.k ?? s.key) + n) }))
  return { ...s, notes, cs, key: from === 0 ? pc(s.key + n) : s.key }
}

export function replace(s, i, ...newCs) {
  return { ...s, cs: [...s.cs.slice(0, i), ...newCs, ...s.cs.slice(i + 1)] }
}
function distribute(c, items) {
  if (items.length === 4 && items[0] === items[1])
    return [{ ...items[0], d: c.d / 2 }, ...items.slice(2).map((a) => ({ ...a, k: c.k, d: c.d / 4 }))]
  const unit = c.d / items.length
  return items.map((a, i) => ({ ...a, k: c.k, d: i === items.length - 1 ? c.d - unit * i : unit }))
}
export function variations(s, i) {
  const c = s.cs[i],
    next = s.cs[i + 1],
    k = pc((c.k ?? s.key) + (s.minor ? 3 : 0))
  const minor = tones[c.q].includes(3),
    root = c.r,
    target = next?.r ?? k,
    group = []
  const quality = (q) => ({ ...c, q }),
    bass = (b) => ({ ...c, b: pc(b) })
  const add = (category, name, items, condition = true) => {
    const on = condition && items.length <= c.d
    const cs = distribute(c, items)
    if (on && cs.length === 1 && title(cs[0]) === title(c)) return
    group.push({ category, name, cs, on, project: on ? replace(s, i, ...cs) : null })
  }
  const V = chord(target + 7, '7'),
    ii = chord(target + 2, next?.q.startsWith('m') ? 'm7♭5' : 'm7')
  add('도미넌트', '세컨더리 도미넌트로 바꾸기', [V], !!next)
  add('도미넌트', '세컨더리 도미넌트 넣기', [c, V], !!next)
  add('도미넌트', '투 파이브로 바꾸기', [ii, V], !!next)
  add('도미넌트', '투 파이브 넣기', [c, c, ii, V], !!next)
  add('도미넌트', '트라이톤 대리화음 넣기', [c, chord(target + 1, '7')], !!next)
  add('디미니시드', '디미니시드로 바꾸기', [quality('dim7')])
  add('디미니시드', '반음 아래에서 접근하기', [c, chord(target - 1, 'dim7')], !!next)
  add('디미니시드', '반음 위에서 접근하기', [c, chord(target + 1, 'dim7')], !!next)
  add(
    '디미니시드',
    '반음씩 올라가기',
    [c, c, chord(target - 2, 'dim7'), chord(target - 1, 'dim7')],
    !!next,
  )
  add('클리셰', '마이너 하행 클리셰', ['m', 'mM7', 'm7', 'm6'].map(quality), minor)
  add('클리셰', '메이저 하행 클리셰', ['', 'M7', '7', '6'].map(quality), !minor)
  add('클리셰', '베이스 하행 클리셰', [c, bass(root - 1), bass(root - 2), bass(root - 3)])
  add('차용화음과 모드', '단조의 4도 빌리기', [chord(k + 5, 'm')])
  add('차용화음과 모드', '♭III M7으로 바꾸기', [chord(k + 3, 'M7')])
  add('차용화음과 모드', '♭VI M7으로 바꾸기', [chord(k + 8, 'M7')])
  add('차용화음과 모드', '♭VII로 바꾸기', [chord(k + 10)])
  add('대리화음과 경과화음', '나란한조의 화음으로 바꾸기', [
    chord(root + (minor ? 3 : -3), minor ? '' : 'm'),
  ])
  add('대리화음과 경과화음', '블랙애더 코드 넣기', [c, chord(target + 3, 'aug', 4, target + 1)], !!next)
  add('대리화음과 경과화음', 'sus4에서 해결하기', [quality('sus4'), c], c.q !== 'sus4')
  add('화음과 베이스', '7th 더하기', [quality(minor ? 'm7' : pc(root - k) === 7 ? '7' : 'M7')])
  add('화음과 베이스', '9th 더하기', [quality(minor ? 'm9' : pc(root - k) === 7 ? '9' : 'M9')])
  add('화음과 베이스', '첫 번째 전위로 바꾸기', [bass(root + tones[c.q][1])])
  add('화음과 베이스', '두 번째 전위로 바꾸기', [bass(root + tones[c.q][2])])
  add('화음과 베이스', '페달 포인트로 잇기', [bass(s.cs[i - 1]?.b ?? s.cs[i - 1]?.r ?? k)])
  add('화음과 베이스', '기본 3화음으로 바꾸기', [chord(root, minor ? 'm' : '')])
  return group
}
export function modulations(s, i, n, melody) {
  const c = s.cs[i],
    shifted = transpose(s, n, i + 1, melody),
    next = shifted.cs[i + 1]
  if (!next) return []
  const k = next.k,
    v = chord(k + 7, '7'),
    dest = chord(next.r + 7, '7')
  const diatonic = (root) =>
    [0, 2, 4, 5, 7, 9].map((p, j) => chord(root + p, [1, 2, 5].includes(j) ? 'm' : ''))
  const old = diatonic(pc((c.k ?? s.key) + (s.minor ? 3 : 0)))
  const common = diatonic(k + (s.minor ? 3 : 0)).find((a) => old.some((o) => title(o) === title(a)))
  return [
    ['새로운 조의 V7 넣기', [c, v]],
    ['다음 코드의 V7 넣기', [c, dest]],
    ['투 파이브로 연결하기', [c, c, chord(k + 2, s.minor ? 'm7♭5' : 'm7'), v]],
    ['공통 화음으로 연결하기', common ? [common, v] : null],
    ['sus4로 긴장감 만들기', [chord(k + 7, '7sus4'), v]],
    ['트라이톤 대리화음으로 연결하기', [c, chord(next.r + 1, '7')]],
    ['바로 전조하기', [c]],
  ].map(([name, items]) => {
    if (!items || items.length > c.d * 2) return { name, on: false }
    const cs = distribute(c, items)
    return { name, cs: [...cs, next], project: replace(shifted, i, ...cs), on: true }
  })
}
