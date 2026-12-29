// Zero-based General MIDI program numbers are also the stable saved identifiers.
export const groups = [
  [
    '건반과 타악기',
    [
      [0, '그랜드 피아노'],
      [4, '일렉 피아노'],
      [16, '오르간'],
      [10, '오르골'],
      [11, '비브라폰'],
      [12, '마림바'],
    ],
  ],
  [
    '기타',
    [
      [24, '나일론 기타'],
      [25, '스틸 기타'],
      [27, '클린 일렉 기타'],
    ],
  ],
  [
    '현악기',
    [
      [40, '바이올린'],
      [42, '첼로'],
      [45, '피치카토'],
      [46, '하프'],
      [48, '스트링 앙상블'],
    ],
  ],
  [
    '관악기',
    [
      [73, '플루트'],
      [71, '클라리넷'],
      [65, '알토 색소폰'],
      [56, '트럼펫'],
    ],
  ],
  [
    '신시사이저',
    [
      [80, '스퀘어 리드'],
      [81, '소우 리드'],
      [89, '웜 패드'],
    ],
  ],
  [
    '베이스',
    [
      [32, '어쿠스틱 베이스'],
      [33, '핑거 베이스'],
      [34, '피크 베이스'],
      [35, '프렛리스 베이스'],
      [36, '슬랩 베이스'],
      [38, '신스 베이스'],
    ],
  ],
]
export const programs = new Map(groups.flatMap(([, items]) => items))
export const defaults = [0, 4, 33]
export const trackNames = ['멜로디', '코드', '베이스']
export const isSelection = (value) =>
  Array.isArray(value) && value.length === 3 && value.every((id) => programs.has(id))
export const instrumentsOf = (s) => (isSelection(s.instruments) ? s.instruments : defaults)
