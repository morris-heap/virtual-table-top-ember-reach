// Filling in what a character carries, and the attacks made from it (VTTER-357). What can be added, what it can do and how
// its numbers are worked out are the GameSet's (engine/equipment.ts), so this names no item.
import { useState } from 'react'
import { carriedRow, type AttackFrom, type CarriedItem, type Column } from '../../../api/src/sheet-definition.ts'
import {
  attackSources, attacksOn, equipmentOptions, itemName, itemsOn, itemTags, rowTags, sameFrom, sameNumber, withAttack, withEquipment, withFrom, withoutWorn,
  withWrittenItem, workedAttack, wornOn, type Attack,
} from '../engine/equipment.ts'
import { blankRow } from '../engine/sheet.ts'
import { fieldOf, type Block } from '../engine/sheetScreen.ts'
import { F, type Editing } from './SheetControls.tsx'
import TagList from './TagList.tsx'

/** The properties of something written in, as one line with commas. It keeps what is typed until the words change elsewhere. */
function OwnProperties({ item, name, set }: { item: CarriedItem; name: string; set: (properties: string[]) => void }) {
  const [text, setText] = useState(item.properties.join(', '))
  const read = (v: string) => v.split(',').map(p => p.trim().slice(0, 80)).filter(Boolean).slice(0, 10)
  return (
    <input className="cs-in" aria-label={`Properties of ${name}`} placeholder="Properties, with commas between" value={text} maxLength={400}
      onChange={e => { setText(e.target.value); set(read(e.target.value)) }} />
  )
}

function ItemRow({ item, at }: { item: CarriedItem; at: Editing }) {
  const { sheet, change, rules } = at
  const { field } = rules.def.equipment!
  const [writing, setWriting] = useState(item.properties.length > 0)
  const kind = carriedRow(rules.def, item)?.name
  const name = itemName(rules, item) || 'the new item'
  const items = itemsOn(sheet, rules)
  const patch = (next: Partial<CarriedItem>) => change({ ...sheet, [field]: items.map(i => (i.id === item.id ? { ...i, ...next } : i)) })
  return (
    <li className="cs-item">
      <input className="cs-in" aria-label={kind ? `Your name for the ${kind}` : 'Name of the item'} placeholder={kind ?? 'What is it?'} value={item.name}
        maxLength={fieldOf(rules, field).max} onChange={e => patch({ name: e.target.value })} />
      <input className="cs-in" type="number" min={1} aria-label={`How many: ${name}`} value={Number.isNaN(item.count) ? '' : item.count} onChange={e => patch({ count: e.target.valueAsNumber })} />
      <button type="button" className="account-btn" aria-label={`Remove ${name}`} onClick={() => change({ ...sheet, [field]: items.filter(i => i.id !== item.id) })}>Remove</button>
      {kind
        ? <span className="cs-item-more">{item.name.trim() && <span className="cs-muted">{kind} </span>}<TagList tags={itemTags(rules, item)} name={name} /></span>
        : <span className="cs-item-more">
          {writing
            ? <OwnProperties item={item} name={name} set={properties => patch({ properties })} />
            : <button type="button" className="cs-prop" aria-label={`Add properties to ${name}`} onClick={() => setWriting(true)}>Add properties</button>}
        </span>}
    </li>
  )
}

export function EquipmentEdit({ help, at }: { help?: string; at: Editing }) {
  const { sheet, change, rules } = at
  const [picked, setPicked] = useState('')
  const options = equipmentOptions(sheet, rules)
  const worn = wornOn(sheet, rules)
  const items = itemsOn(sheet, rules)
  const add = () => {
    const [table, row] = picked.split('/')
    change(withEquipment(sheet, table, row, rules))
    setPicked('')
  }
  return (
    <>
      <div className="cs-add-from">
        <F label="Add equipment" topic={help} at={at}>{id => (
          <select id={id} className="cs-in" value={picked} onChange={e => setPicked(e.target.value)}>
            <option value="">Choose…</option>
            {options.map(({ table, rows }) => (
              <optgroup key={table.id} label={table.label}>{rows.map(r => <option key={r.id} value={`${table.id}/${r.id}`}>{r.label}</option>)}</optgroup>
            ))}
          </select>
        )}</F>
        <button type="button" className="account-btn" disabled={!picked} onClick={add}>Add</button>
        <button type="button" className="account-btn" onClick={() => change(withWrittenItem(sheet, rules))}>Write in an item</button>
      </div>
      {(worn.length > 0 || items.length > 0) && (
        <ul className="cs-items" aria-label={fieldOf(rules, rules.def.equipment!.field).label}>
          {worn.map(({ table, row }) => (
            <li key={table.id} className="cs-item worn">
              <span><b>{row.name}</b>{row.name !== table.label && <span className="cs-muted"> {table.label}</span>}</span>
              <button type="button" className="account-btn" aria-label={`Remove ${row.name}${row.name !== table.label ? ` ${table.label}` : ''}`} onClick={() => change(withoutWorn(sheet, table, rules))}>Remove</button>
              <span className="cs-item-more"><TagList tags={rowTags(rules, row)} name={row.name} /></span>
            </li>
          ))}
          {items.map(item => <ItemRow key={item.id} item={item} at={at} />)}
        </ul>
      )}
    </>
  )
}

/** A number the rules work out: shown as it is, until the player types over it. Left blank, or as the rules have it, it is theirs again. */
function Worked({ id, label, typed, worked, placeholder, max, set }: {
  id: string; label: string; typed: string; worked: string; placeholder?: string; max: number; set: (v: string) => void
}) {
  const [typing, setTyping] = useState(false)
  if (!typed && !typing) return (
    <span className="cs-worked">
      <output id={id}>{worked}</output>
      <button type="button" className="cs-prop" aria-label={`Type over ${label}`} onClick={() => { setTyping(true); set(worked) }}>Type over</button>
    </span>
  )
  return (
    <span className="cs-worked">
      <input id={id} className="cs-in" autoFocus={typing} placeholder={placeholder} value={typed} maxLength={max} onChange={e => { setTyping(true); set(e.target.value) }} onBlur={() => { setTyping(false); if (typed && sameNumber(typed, worked)) set('') }} />
      <button type="button" className="cs-prop" aria-label={`Use the rules' number for ${label}`} onClick={() => { setTyping(false); set('') }}>Use {worked}</button>
    </span>
  )
}

const keyOf = (f: AttackFrom) => JSON.stringify([f.source, f.id, f.grip ?? ''])

export function AttackEdit({ block: b, at }: { block: Extract<Block, { type: 'rows' }>; at: Editing }) {
  const { sheet, change, rules } = at
  const { columns } = fieldOf(rules, b.field)
  const rows = attacksOn(sheet, rules)
  const sources = attackSources(sheet, rules)
  const left = sources.filter(s => !s.added)
  const set = (next: Attack[]) => change({ ...sheet, [b.field]: next })
  return (
    <>
      {rows.some(r => !r.from) && (
        <p className="cs-budget">What you wrote by hand stays as it is. To have its numbers worked out, add the item to your equipment, then pick it under From.</p>
      )}
      {rows.map((row, i) => {
        const { worked, warnings, tags } = workedAttack(sheet, row, rules)
        const name = String(row[columns[0].id] || `${b.one} ${i + 1}`)
        const now = sources.find(s => row.from && sameFrom(s.from, row.from))
        const control = (c: Column) => {
          const { help, placeholder } = b.columns[c.id] ?? {}
          const value = row[c.id] as string | number
          const patch = (next: string | number) => set(rows.map((x, j) => (j === i ? { ...x, [c.id]: next } : x)))
          return (
            <F key={c.id} label={c.label} topic={help} at={at}>{id => (
              Object.hasOwn(worked, c.id) ? <Worked id={id} label={`${c.label} of ${name}`} typed={String(value)} worked={worked[c.id]} placeholder={placeholder} max={c.max} set={patch} />
                : c.type === 'int' ? <input id={id} type="number" min={c.min} className="cs-in" value={Number.isNaN(value) ? '' : value} onChange={e => patch(e.target.valueAsNumber)} />
                  : <input id={id} className="cs-in" placeholder={row.from ? undefined : placeholder} value={value} maxLength={c.max} onChange={e => patch(e.target.value)} />
            )}</F>
          )
        }
        return (
          <div key={i} className="cs-attack" role="group" aria-label={name}>
            {columns.slice(0, 3).map(control)}
            <F label="From" at={at}>{id => (
              <select id={id} className="cs-in" value={row.from ? keyOf(row.from) : ''}
                onChange={e => change(withFrom(sheet, i, sources.find(s => keyOf(s.from) === e.target.value)?.from ?? null, rules))}>
                <option value="">Written by hand</option>
                {row.from && !now && <option value={keyOf(row.from)}>{row.from.id}</option>}
                {sources.map(s => <option key={keyOf(s.from)} value={keyOf(s.from)}>{s.name}</option>)}
              </select>
            )}</F>
            {tags.length > 0 && <div className="cs-attack-tags"><TagList tags={tags} name={name} /></div>}
            {warnings.map(w => <p key={w} className="cs-differs" role="status">{w}</p>)}
            {columns.slice(3).map(control)}
            <button type="button" className="account-btn" onClick={() => set(rows.filter((_, j) => j !== i))}>Remove {b.one} {i + 1}</button>
          </div>
        )
      })}
      {left.length > 0 && (
        <div className="cs-add-attacks" role="group" aria-label="Add from what you have">
          {left.map(s => <button key={keyOf(s.from)} type="button" className="chip" onClick={() => change(withAttack(sheet, s.from, rules))}><span aria-hidden="true">+</span><span className="sr-only">Add</span> {s.name}</button>)}
        </div>
      )}
      <div><button type="button" className="account-btn" onClick={() => set([...rows, blankRow(columns)])}>Write your own {b.one}</button></div>
    </>
  )
}
