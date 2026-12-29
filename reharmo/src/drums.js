// The kit IDs are General MIDI percussion program numbers in SoundFont bank 128.
export const kits = new Map([
  [0, '스탠더드'],
  [16, '파워'],
  [40, '브러시'],
  [24, '일렉트로닉'],
  [25, '808'],
])
export const DRUM = 3
export const CLICK = 4
export const drumProgram = (kit) => 128 + kit

// One 4/4 bar per pattern. Each group covers a beat, using either four
// sixteenths or three eighth-note triplets. Capitals mark accents.
const sounds = {
  k: 36,
  s: 38,
  c: 39,
  r: 37,
  h: 42,
  o: 46,
  f: 44,
  y: 51,
  b: 53,
  t: 45,
  l: 41,
}
const eighth = 'H.h. H.h. H.h. H.h.'
const sixteenth = 'Hhhh Hhhh Hhhh Hhhh'
const backbeat = '.... S... .... S...'
const four = 'K... K... K... K...'
const styles = [
  ['pop', '팝 8비트', 'K... ..k. K... ....', backbeat, eighth],
  ['rock', '록 비트', 'K.k. .... K.k. ..k.', backbeat, 'H.h. H.h. H.h. H.O.'],
  ['ballad', '발라드', 'K... .... ..k. ....', '.... .... S... ...r', 'h.h. h.h. H.h. h.o.'],
  ['sixteen', '16비트 팝', 'K... ...k K.k. ....', backbeat, sixteenth],
  ['funk', '펑크 (Funk)', 'K..k ..k. .k.. k..k', '...s S..s ..s. S.s.', 'H.hh h.h. hH.h h.o.'],
  ['disco', '디스코', four, '.... C... .... C...', 'h.O. h.O. h.O. h.O.'],
  ['house', '하우스', four, backbeat, '..O. .hOh ..O. .hOh'],
  ['hiphop', '힙합', 'K..k .... ..K. .k..', '.... S... ...s S...', 'H.h. h.hh H.h. h..h'],
  ['trap', '트랩', 'K... ..k. .... k..k', '.... .... C... ....', 'H.h. hhhh H.h. hhHH'],
  ['shuffle', '셔플', 'K.. ..k K.. ..k', '... S.. ... S..', 'H.h H.h H.h H.o'],
  ['swing', '재즈 스윙', 'k.. ... k.. ...', '..r ... .s. ..r', 'Y.. Y.y Y.. Y.y', '... F.. ... F..'],
  ['bossa', '보사노바', 'K..k .... K..k ....', 'R..r ..R. ..r. R...', 'h.h. H.h. h.h. H.h.'],
  ['reggae', '레게 원 드롭', '.... .... K... ....', '.... .... R... ..r.', '..H. .hH. ..H. .hO.'],
  ['latin', '라틴 팝', 'K... ..k. .... ..k.', 'R..r ..R. R... r...', 'B.b. b.B. b.b. B.b.'],
  ['breaks', '브레이크비트', 'K... ..k. ..K. .k..', '.... S..s .s.. S..s', 'H.h. h.o. H.hh h.h.'],
  [
    'toms',
    '탐 그루브',
    'K... ..k. K... .k..',
    '.... S... .... S...',
    'T.t. ..l. T.tt ..Ll',
    '.... F... .... F...',
  ],
]
function parseBar(parts) {
  const hits = []
  const steps = parts[0].replaceAll(' ', '').length
  for (const row of parts) {
    for (const [i, ch] of [...row.replaceAll(' ', '')].entries()) {
      if (ch === '.') continue
      const key = ch.toLowerCase()
      const v = ch === key ? (key === 's' ? 0.36 : 0.58) : 0.94
      const d = Math.min(4 / steps, key === 'o' ? 0.45 : 0.19)
      hits.push({ track: DRUM, t: (4 * i) / steps, p: sounds[key], v, d })
    }
  }
  return { steps, hits: hits.sort((a, b) => a.t - b.t) }
}
export const grooves = new Map([
  ['off', { name: '사용 안 함', steps: 16, hits: [] }],
  ...styles.map(([id, name, ...parts]) => [id, { name, ...parseBar(parts) }]),
])
const defaults = { kit: 0, pattern: 'off' }
export const validDrums = (d) => d != null && kits.has(d.kit) && grooves.has(d.pattern)
export const drumsOf = (s) => (validDrums(s.drums) ? s.drums : defaults)

// Keep the bar phase through chord changes, partial previews and live changes.
// Percussion is triggered on attack only, never partway through a previous hit.
export function drumEvents(pattern, from, end) {
  const { hits } = grooves.get(pattern)
  const list = []
  if (!hits.length) return list
  for (let bar = Math.floor(from / 4) * 4; bar < end; bar += 4) {
    for (const hit of hits) {
      const t = bar + hit.t
      if (t >= from && t < end) list.push({ ...hit, t, d: Math.min(hit.d, end - t) })
    }
  }
  return list
}
