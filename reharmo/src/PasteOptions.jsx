import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { allPasteFields, pasteCells, pasteKeys } from './barClipboard'
import { PastePresets } from './PastePresets'
import { programs, trackNames } from './instruments'
import { DRUM, kits, grooves } from './drums'
import { chordPatterns, bassPatterns } from './accompaniment'

const labels = [...trackNames, '드럼']
const fields = { program: '악기', volume: '볼륨', pattern: '반주 패턴' }
const columns = pasteKeys.map((key) => pasteCells.filter((cell) => cell.key === key))
const rows = labels.map((_, track) => pasteCells.filter((cell) => cell.track === track))

export function describe(clipboard, { track, key }) {
  const read = (clip) => (key === 'pattern' ? clip.patterns[track - 1].id : clip.tracks[track][key])
  const value = read(clipboard[0])
  if (clipboard.some((clip) => read(clip) !== value)) return '마디별로 다름'
  if (key === 'volume') return Math.round(value * 100) + '%'
  if (key === 'program') return (track === DRUM ? kits : programs).get(value)
  if (track === DRUM) return grooves.get(value).name
  return (track === 1 ? chordPatterns : bassPatterns).find(([id]) => id === value)?.[1] ?? '쉬기'
}

export function pasteSummary(selected) {
  if (!selected.size) return '붙여넣을 항목을 선택하세요'
  if (selected.size === allPasteFields.size) return '모든 파트의 악기, 볼륨, 반주 패턴'
  return rows
    .map((row, i) => {
      const chosen = row.filter((cell) => selected.has(cell.id))
      if (!chosen.length) return ''
      return (
        labels[i] +
        ' ' +
        (chosen.length === row.length ? '전체' : chosen.map((cell) => fields[cell.key]).join('·'))
      )
    })
    .filter(Boolean)
    .join(' / ')
}

function CheckGroup({ cells, name, children, selected, onChange }) {
  const ref = useRef()
  const count = cells.filter((cell) => selected.has(cell.id)).length
  const all = count === cells.length
  useLayoutEffect(() => {
    ref.current.indeterminate = count > 0 && !all
  }, [count, all])
  function toggle() {
    const next = new Set(selected)
    for (const { id } of cells) {
      if (all) next.delete(id)
      else next.add(id)
    }
    onChange(next)
  }
  return (
    <label className="row" title={name}>
      <input type="checkbox" ref={ref} aria-label={name} checked={all} onChange={toggle} />
      {children}
    </label>
  )
}

export const PasteOptions = React.memo(function PasteOptions({
  clipboard,
  pasteFields,
  setPasteFields,
  library,
  toast,
}) {
  const [open, setOpen] = useState(false)
  const values = useMemo(
    () => Object.fromEntries(pasteCells.map((cell) => [cell.id, describe(clipboard, cell)])),
    [clipboard],
  )
  const props = { selected: pasteFields, onChange: setPasteFields }
  const all = pasteFields.size === allPasteFields.size
  return (
    <section className={'pasteOptions' + (all ? '' : ' filtered')} aria-label="붙여넣기 항목">
      <div className="pasteHeading">
        <button
          type="button"
          className="filterToggle"
          aria-label="붙여넣기 옵션"
          aria-expanded={open}
          aria-controls="pasteChecklist"
          onClick={() => setOpen((value) => !value)}
        >
          <SlidersHorizontal />
          붙여넣기 옵션
          <b>{all ? '전체' : pasteFields.size + ' / ' + allPasteFields.size}</b>
          <ChevronDown />
        </button>
        <span role="status">{pasteSummary(pasteFields)}</span>
        {open && (
          <div className="filterActions">
            <button type="button" disabled={all} onClick={() => setPasteFields(allPasteFields)}>
              모두 선택
            </button>
            <button type="button" disabled={!pasteFields.size} onClick={() => setPasteFields(new Set())}>
              모두 해제
            </button>
          </div>
        )}
      </div>
      <div id="pasteChecklist" hidden={!open}>
        <PastePresets
          selected={pasteFields}
          onLoad={setPasteFields}
          summary={pasteSummary}
          library={library}
          toast={toast}
        />
        <table aria-label="파트별 붙여넣기 항목">
          <thead>
            <tr>
              <th scope="col">파트</th>
              {columns.map((column, i) => {
                const text = fields[pasteKeys[i]]
                return (
                  <th key={text} scope="col">
                    <CheckGroup {...props} name={text + ' 전체 선택'} cells={column}>
                      {text}
                    </CheckGroup>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <th scope="row">
                  <CheckGroup {...props} name={labels[i] + ' 전체 선택'} cells={row}>
                    <i className={'dot' + i} />
                    {labels[i]}
                  </CheckGroup>
                </th>
                {row.map((cell) => (
                  <td key={cell.id}>
                    <CheckGroup
                      {...props}
                      name={labels[i] + ' ' + fields[cell.key] + ' 붙여넣기'}
                      cells={[cell]}
                    >
                      <span>{values[cell.id]}</span>
                    </CheckGroup>
                  </td>
                ))}
                {i === 0 && (
                  <td className="noPattern" aria-label="멜로디 반주 패턴 없음">
                    —
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
})
