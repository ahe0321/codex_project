import React, { useRef, useLayoutEffect } from 'react'
import { ArrowUp, ArrowDown, Trash2, Plus, ListMusic, Bookmark, Library, FileJson } from 'lucide-react'
import { melodyStyles } from './melodyPresets'
import { sameBars } from './barPresets'
import examples from './barExamples.json'

export function pairLibrary(saved, first) {
  const presets = first ? [first, ...saved.filter((p) => p.name !== first.name)] : saved
  const demos = examples.presets.map((p, i) => ({
    ...p,
    example: true,
    style: ['pop', 'swing', 'ballad'][i],
    name: saved.some((item) => item.name === p.name) ? '예제 · ' + p.name : p.name,
  }))
  return [...presets, ...demos]
}

export function suggestPair(presets, pairs) {
  const saved = presets.filter((p) => !p.example)
  const preferred = saved.length ? saved : presets
  const preset = preferred[pairs.length % preferred.length]
  const first =
    melodyStyles.find((s) => s.id === preset.style) ?? melodyStyles[pairs.length % melodyStyles.length]
  for (const p of [preset, ...presets]) {
    for (const style of [first, ...melodyStyles]) {
      if (!pairs.some((row) => row.preset === p && row.style === style)) return { style, preset: p }
    }
  }
}

export function PairOrder({
  presets,
  pairs,
  setPairs,
  start,
  close,
  failed,
  scattered,
  savePair,
  openLibrary,
  openFiles,
  notice,
}) {
  const list = useRef(null)
  useLayoutEffect(() => {
    if (notice && pairs.at(-1)?.name) list.current.scrollTop = list.current.scrollHeight
  }, [])
  const groups = [[], []]
  presets.forEach((preset, index) => {
    groups[preset.example ? 1 : 0].push(
      <option key={index} value={index}>
        {preset.name}
      </option>,
    )
  })
  const suggestion = suggestPair(presets, pairs)
  const distinct = pairs.some(
    (row) => row.style !== pairs[0].style || !sameBars(row.preset, pairs[0].preset),
  )
  function update(index, changes) {
    setPairs(pairs.map((row, i) => (i === index ? { ...row, ...changes, name: undefined } : row)))
  }
  function reveal(index) {
    requestAnimationFrame(() => list.current?.children[index]?.scrollIntoView({ block: 'nearest' }))
  }
  function move(index, delta) {
    const next = pairs.slice()
    const dest = index + delta
    ;[next[dest], next[index]] = [next[index], next[dest]]
    setPairs(next)
    reveal(dest)
  }
  return (
    <section className="pairSetup" aria-label="조합 비교 순서">
      <div className="row">
        <button type="button" className="outline openPairs" onClick={openLibrary}>
          <Library />
          저장한 조합
        </button>
        <button type="button" className="outline openPairs" onClick={openFiles}>
          <FileJson />
          조합 파일
        </button>
        <button
          type="button"
          disabled={!suggestion}
          onClick={() => {
            setPairs([...pairs, suggestion])
            reveal(pairs.length)
          }}
        >
          <Plus />
          조합 추가
        </button>
      </div>
      {notice && (
        <p role="status" className="pairNotice">
          {notice}
        </p>
      )}
      <p>위에서부터 한 번씩 반복해요. 각 줄의 책갈피로 조합을 저장할 수 있어요.</p>
      {scattered && <p>선택하지 않은 중간 마디는 원곡 그대로 연주해요.</p>}
      <div className="pairRows" ref={list}>
        {pairs.map(({ style, preset }, i) => (
          <div className="pairRow" key={i}>
            {pairs[i].name && <strong className="pairTag">{pairs[i].name}</strong>}
            <b>{i + 1}</b>
            <label>
              멜로디 프리셋
              <select
                aria-label={i + 1 + '번 멜로디 프리셋'}
                value={style.id}
                onChange={(e) => update(i, { style: melodyStyles.find((s) => s.id === e.target.value) })}
              >
                {melodyStyles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              마디 프리셋
              <select
                aria-label={i + 1 + '번 마디 프리셋'}
                title={preset.name + ' · ' + preset.bars.length + '개 마디'}
                value={presets.indexOf(preset)}
                onChange={(e) => update(i, { preset: presets[+e.target.value] })}
              >
                {!presets.includes(preset) && <option value={-1}>{preset.name} · 저장본</option>}
                {groups[0].length > 0 && <optgroup label="저장한 마디 프리셋">{groups[0]}</optgroup>}
                <optgroup label="예제 마디 프리셋">{groups[1]}</optgroup>
              </select>
            </label>
            <div className="pairTools">
              <button
                type="button"
                aria-label={i + 1 + '번 조합 저장'}
                title="조합 저장"
                onClick={() => savePair(pairs[i])}
              >
                <Bookmark />
              </button>
              <button
                type="button"
                aria-label={i + 1 + '번 조합 위로'}
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                aria-label={i + 1 + '번 조합 아래로'}
                disabled={i === pairs.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </button>
              <button
                type="button"
                aria-label={i + 1 + '번 조합 삭제'}
                disabled={pairs.length === 1}
                onClick={() => setPairs(pairs.filter((_, n) => n !== i))}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        ))}
      </div>
      {!distinct && (
        <p className="arrWarning" role="status">
          서로 다른 조합을 두 개 이상 만들어 주세요.
        </p>
      )}
      {failed && <p role="alert">오디오를 시작하지 못했어요. 브라우저 소리 설정을 확인하세요.</p>}
      <div className="fileActions">
        <button type="button" className="outline" onClick={close}>
          취소
        </button>
        <button type="button" className="primary" disabled={!distinct} onClick={start}>
          <ListMusic />
          조합 비교 시작
        </button>
      </div>
    </section>
  )
}
