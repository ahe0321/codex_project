import React, { useState, useMemo } from 'react'
import {
  Check,
  Headphones,
  Download,
  Copy,
  ArrowLeft,
  ArrowRight,
  Scissors,
  Trash2,
  RotateCcw,
  Square,
  ChevronDown,
} from 'lucide-react'
import {
  names,
  tones,
  title,
  role,
  roleName,
  pc,
  timed,
  patterns,
  shift,
  base,
  barsOf,
  lengthOf,
  repeat,
  analyze,
  candidates,
  replace,
  variations,
  modulations,
  overlap,
  roman,
} from './harmony'
import { Select, Num } from './Stage'
import { hasDrums } from './bars'
import { encode } from './audio'
export function download(data, type, name) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
const chain = (cs) => cs.map(title).join(' → ')
const scoreText = (score) => (score == null ? '멜로디 없음' : score + '점')
function Actions({ id, previewId, listen, apply }) {
  const active = id === previewId
  return (
    <div className="row actions">
      <button className="outline" onClick={listen}>
        {active ? <Square /> : <Headphones />}
        {active ? '정지' : '미리 듣기'}
      </button>
      <button className="primary" onClick={apply}>
        <Check />
        적용
      </button>
    </div>
  )
}
function Presets({ s, i, c, commit, preview, previewId }) {
  const [where, place] = useState(0)
  const cards = useMemo(() => {
    const start = [0, c.t, lengthOf(s.cs)][where],
      prefix = where === 0 ? [] : where === 1 ? s.cs.slice(0, i) : s.cs
    const ns = overlap(s.notes, start, Infinity)
    return patterns
      .map((p) => {
        const cs = p.cs.map((a) =>
          shift(a, where === 1 && c.k != null ? pc(c.k + (s.minor ? 3 : 0)) : base(s)),
        )
        const count =
          where === 2
            ? lengthOf(cs)
            : Math.max(4, Math.max(barsOf(s.notes) * 4, s.edited ? lengthOf(s.cs) : 0) - start)
        const fill = repeat(cs, count).map((a) => ({ ...a, k: where === 1 ? c.k : undefined }))
        const project = { ...s, cs: [...prefix, ...fill] }
        return { ...p, cs, project, start, idx: prefix.length, ...analyze(ns, fill, start) }
      })
      .sort((a, b) => b.score - a.score)
  }, [where, s, i, c.t, c.k])
  return (
    <>
      <div className="sectionTop">
        <div>
          <h2>대표 코드 진행</h2>
          <p>
            멜로디와 잘 어울리는 순서예요. 점수는 음이 얼마나 잘 어우러지는지 보여 주는 참고값이에요.
          </p>
        </div>
        <label className="row">
          적용 방식
          <Select
            label="적용 방식"
            value={where}
            onChange={(v) => place(+v)}
            items={['전체 바꾸기 (멜로디 끝까지)', '선택한 코드부터 바꾸기', '마지막에 이어 붙이기']}
          />
        </label>
      </div>
      <div className="cards">
        {cards.map((p) => (
          <article key={p.name}>
            <div className="row cardTitle">
              <h3>{p.name}</h3>
              <small>{p.num}</small>
              <strong>
                {p.score != null ? '적합도 ' : ''}
                {scoreText(p.score)}
              </strong>
            </div>
            <p>{p.desc}</p>
            <div className="formula">{chain(p.cs)}</div>
            <Actions
              id={p.name}
              previewId={previewId}
              listen={() => preview(p.name, p.project, p.start, lengthOf(p.project.cs))}
              apply={() => commit(p.project, p.idx, '코드 진행을 적용했어요.')}
            />
          </article>
        ))}
      </div>
    </>
  )
}
function Edit({ s, i, c, commit, swap, split, remove, move }) {
  const change = (patch) => commit(replace(s, i, { ...s.cs[i], ...patch }), i, '', true)
  const quality = Object.keys(tones).map((k) => [k, k || '메이저'])
  return (
    <>
      <h2>이 구간에 어울리는 코드</h2>
      <p>후보를 누르면 코드를 교체하고 앞뒤를 함께 들려줘요. 다른 위치로 끌어다 놓을 수도 있어요.</p>
      <div className="choices">
        {candidates(s, c).map(({ a, score }) => (
          <button
            key={title(a)}
            className={'outline ' + (title(a) === title(c) ? 'chosen' : '')}
            draggable
            onDragStart={(e) => e.dataTransfer.setData('application/chord', JSON.stringify([a.r, a.q]))}
            onClick={() => swap(i, a)}
            title={roleName[role(a, s)] + ' · ' + tones[a.q].map((x) => names[pc(a.r + x)]).join(' ')}
          >
            <i className={role(a, s)} />
            {title(a)} <small>{scoreText(score)}</small>
          </button>
        ))}
      </div>
      <h3>직접 편집</h3>
      <div className="row fields">
        <label>
          근음
          <Select items={names} value={c.r} onChange={(v) => change({ r: +v })} />
        </label>
        <label>
          종류
          <Select items={quality} value={c.q} onChange={(q) => change({ q })} />
        </label>
        <label>
          베이스
          <Select
            items={[['', '근음과 같게'], ...names.map((n, j) => [j, n])]}
            value={c.b ?? ''}
            onChange={(v) => change({ b: v === '' ? null : +v })}
          />
        </label>
        <label>
          길이 (박)
          <Num min={1} max={32} value={c.d} onChange={(d) => change({ d })} />
        </label>
      </div>
      <div className="row tools">
        <button className="outline" disabled={c.d <= 0.125} onClick={() => split(c.d / 2)}>
          <Scissors />
          반으로 나누기
        </button>
        <button className="outline" onClick={() => commit(replace(s, i, s.cs[i], s.cs[i]), i + 1)}>
          <Copy />
          뒤에 복제
        </button>
        <button className="outline" disabled={!i} onClick={() => move(-1)}>
          <ArrowLeft />
          앞으로
        </button>
        <button className="outline" disabled={i === s.cs.length - 1} onClick={() => move(1)}>
          <ArrowRight />
          뒤로
        </button>
        <button className="outline danger" disabled={s.cs.length === 1} onClick={remove}>
          <Trash2 />
          삭제
        </button>
      </div>
      <p>길이를 바꾸거나 삭제하면 뒤에 있는 코드도 함께 이동해요.</p>
    </>
  )
}
function Suggestion({ item, s, i, c, previewId, preview, commit }) {
  if (!item.on)
    return (
      <article className="unavailable">
        <h3>{item.name}</h3>
        <p>이 구간에서는 사용할 수 없어요.</p>
      </article>
    )
  const { name, cs, project } = item
  const span = lengthOf(cs),
    ns = overlap(project.notes, c.t, c.t + span)
  const { hits } = analyze(ns, cs, c.t)
  return (
    <article>
      <h3>{name}</h3>
      <div className="formula">{chain(cs)}</div>
      <p className={hits ? 'danger' : ''}>
        {ns.length ? (hits ? '멜로디와 충돌 ' + hits + '곳' : '멜로디와 잘 어울려요.') : '멜로디 없음'}
      </p>
      <Actions
        id={name}
        previewId={previewId}
        listen={() =>
          preview(name, project, Math.max(0, c.t - 4), Math.min(lengthOf(project.cs), c.t + span + 4))
        }
        apply={() => commit(project, i, '변경을 적용했어요.')}
      />
    </article>
  )
}
function Modify(props) {
  const { s, i } = props,
    items = variations(s, i)
  const groups = [...new Set(items.filter((a) => a.on).map((a) => a.category))]
  const off = items.filter((a) => !a.on)
  return (
    <>
      <p>
        선택한 구간에 쓸 수 있는 기법이에요.{' '}
        {s.cs[i + 1] ? '다음 코드는 ' + title(s.cs[i + 1]) + '입니다.' : '마지막 코드입니다.'}
      </p>
      {groups.map((category, idx) => {
        const group = items.filter((a) => a.on && a.category === category)
        return (
          <details key={category} open={idx === 0}>
            <summary>
              <ChevronDown />
              {category} ({group.length})
            </summary>
            <div className="cards">
              {group.map((a) => (
                <Suggestion key={a.name} item={a} {...props} />
              ))}
            </div>
          </details>
        )
      })}
      {!!off.length && (
        <details>
          <summary>
            <ChevronDown />이 구간에서 쓸 수 없는 기법 ({off.length})
          </summary>
          <p>{off.map((a) => a.name).join(', ')}</p>
        </details>
      )}
    </>
  )
}
function Modulate(props) {
  const { s, i, c } = props,
    [n, setN] = useState(2),
    [mel, setMel] = useState(true),
    next = s.cs[i + 1]
  if (!next)
    return <p>전조할 구간 바로 앞의 코드를 선택해 주세요. 현재 마지막 코드가 선택되어 있어요.</p>
  return (
    <>
      <p>
        다음 코드 {title(next)}부터 끝까지 새로운 조로 옮겨요. 멜로디가 이미 전조된 경우 체크를
        해제하세요.
      </p>
      <div className="row mod">
        <Select
          label="전조 간격"
          items={[1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5].map((v) => [
            v,
            (v > 0 ? '+' : '') + v + ' 반음 → ' + names[pc((next.k ?? s.key) + v)],
          ])}
          value={n}
          onChange={(v) => setN(+v)}
        />
        <label className="row">
          <input type="checkbox" checked={mel} onChange={(e) => setMel(e.target.checked)} />
          멜로디도 함께 이동
        </label>
      </div>
      <h3>연결 방법</h3>
      <div className="cards">
        {modulations(s, i, n, mel).map((a) => (
          <Suggestion key={a.name} item={a} {...props} />
        ))}
      </div>
    </>
  )
}
function Export({ s, smooth, toast, reset }) {
  const [bass, setBass] = useState('separate'),
    [includeMelody, setMel] = useState(null),
    [includeDrums, setIncludeDrums] = useState(true)
  const mel = s.notes.length > 0 && (includeMelody ?? !!s.edited)
  const chart =
    timed(s.cs)
      .map((a) => (a.t % 4 === 0 ? '| ' : '') + title(a) + ' ')
      .join('') + '|'
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(chart)
      toast('코드 악보를 복사했어요.')
    } catch {
      document.querySelector('#chart').select()
      toast('선택한 텍스트를 복사해 주세요.')
    }
  }
  return (
    <>
      <h2>MIDI 내보내기</h2>
      <p>
        연주한 음표와 마디별 악기 번호(GM), 볼륨(CC7)을 저장해요. 실제 음색은 재생 프로그램에 따라
        달라져요.
      </p>
      {bass === 'merge' && (
        <p>
          베이스를 코드와 합치면 두 파트가 코드 악기와 볼륨을 공유해요. 베이스 설정을 유지하려면 별도
          트랙을 선택하세요.
        </p>
      )}
      <div className="row mod">
        <label className="row">
          베이스
          <Select
            items={[
              ['separate', '별도 트랙으로'],
              ['merge', '코드와 합치기'],
              ['none', '넣지 않기'],
            ]}
            value={bass}
            onChange={setBass}
          />
        </label>
        <label className="row">
          <input
            type="checkbox"
            disabled={!s.notes.length}
            checked={mel}
            onChange={(e) => setMel(e.target.checked)}
          />
          멜로디 포함
        </label>
        {hasDrums(s) && (
          <label className="row">
            <input
              type="checkbox"
              checked={includeDrums}
              onChange={(e) => setIncludeDrums(e.target.checked)}
            />
            드럼 포함
          </label>
        )}
        <button
          className="primary"
          onClick={() =>
            download(
              encode(s, smooth, bass, mel, includeDrums),
              'audio/midi',
              (s.file?.replace(/\.midi?$/i, '') || '리하모') + '-코드.mid',
            )
          }
        >
          <Download />
          MIDI 저장
        </button>
      </div>
      <h3>코드 악보</h3>
      <div className="row chart">
        <textarea id="chart" aria-label="코드 악보" value={chart} readOnly />
        <button className="outline" onClick={copy}>
          <Copy />
          복사
        </button>
      </div>
      <button className="outline" onClick={reset}>
        <RotateCcw />
        예시 상태로 되돌리기
      </button>
    </>
  )
}
const tabs = ['대표 코드 진행', '코드 다시 선택', '코드 가공', '전조', '내보내기']
const panes = [Presets, Edit, Modify, Modulate, Export]
export function Panels(props) {
  const { tab, setTab, s, i } = props,
    Panel = panes[tab],
    c = timed(s.cs)[i]
  return (
    <main className="wrap">
      <nav role="tablist">
        {tabs.map((name, j) => (
          <button key={name} role="tab" aria-selected={tab === j} onClick={() => setTab(j)}>
            {name}
          </button>
        ))}
      </nav>
      <div className="panel" role="tabpanel">
        {tab > 0 && tab < 4 && (
          <h2 className="current">
            {Math.floor(c.t / 4) + 1}마디 · {title(c)}{' '}
            <span>
              {roman(c, s)} · {c.d}박
            </span>
          </h2>
        )}
        <Panel {...props} c={c} />
      </div>
    </main>
  )
}
