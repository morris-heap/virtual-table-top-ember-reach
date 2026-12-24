// The editable character sheet with guided creation (docs/mockups/character-sheet-edit.html). The GameSet lays it out
// (`edit` in data/gamesets/<id>/screen.json, VTTER-255); this draws each kind of block and names no game's fields. What
// a change means comes from engine/sheet.ts, and the help from engine/help.ts.
import { useId, useState, type ReactNode } from 'react'
import { evaluate } from '../../../api/src/sheet-formula.ts'
import {
  blankRow, canAct, canLower, canLowerRank, canRaise, canRaiseRank, creationSteps, isGuided, offeredItems, pointBuy, rankGrants, scopeOf, signed, tableOptions, topRank,
  withBonus, withItem, withPick, withRoll, withTableRow, type CharacterSheet, type Picked, type Row,
} from '../engine/sheet.ts'
import { fieldOf, sheetRules, type AddFrom, type Block, type Input, type Section, type SheetRules } from '../engine/sheetScreen.ts'
import { holds, say, sayRow, type Scope, type Text } from '../engine/sheetText.ts'
import { RowsField } from './GenericField.tsx'
import Help from './Help.tsx'
import { Entries, Line } from './SheetParts.tsx'

type Change = (next: CharacterSheet) => void
interface Editing { sheet: CharacterSheet; change: Change; rules: SheetRules; scope: Scope; guided: boolean; error: string }

/** A labelled control with its help button beside the label. `id` is for a control a creation step leads to. */
function F({ label, topic, at, className, id: fixed, children }: {
  label: string; topic?: string; at: Editing; className?: string; id?: string; children: (id: string) => ReactNode
}) {
  const generated = useId()
  const id = fixed ? `cs-${fixed}` : generated
  return (
    <div className={`cs-f${className ? ` ${className}` : ''}`}>
      <div className="cs-flabel"><label htmlFor={id}>{label}</label>{topic && <Help topic={topic} sheet={at.sheet} label={label} rules={at.rules} />}</div>
      {children(id)}
    </div>
  )
}

function Steps({ sheet, rules }: { sheet: CharacterSheet; rules: SheetRules }) {
  const steps = creationSteps(sheet, rules)
  const next = steps.find(s => !s.done)?.id
  return (
    <nav className="cs-steps" aria-label="Character creation steps">
      {steps.map((s, i) => (
        <button key={s.id} type="button" className={`cs-step${s.done ? ' done' : ''}${s.id === next ? ' now' : ''}`}
          aria-current={s.id === next ? 'step' : undefined}
          onClick={() => document.getElementById(`cs-${s.id}`)?.focus()}>
          <b>{i + 1} {s.title}{s.done && <span className="sr-only"> (done)</span>}</b>{s.summary}
        </button>
      ))}
    </nav>
  )
}

/** −/+ buttons. `canLower`/`canRaise` replace the min/max check where a rule decides (guided creation). */
function Stepper({ label, value, min, max, canLower = value > min, canRaise = value < max, show = String, onChange }: {
  label: string; value: number; min: number; max: number; canLower?: boolean; canRaise?: boolean; show?: (n: number) => string; onChange: (n: number) => void
}) {
  return (
    <span className="cs-stepper">
      <button type="button" aria-label={`Lower ${label}`} disabled={!canLower} onClick={() => onChange(value - 1)}>−</button>
      <b aria-label={`${label} ${value}`}>{show(value)}</b>
      <button type="button" aria-label={`Raise ${label}`} disabled={!canRaise} onClick={() => onChange(value + 1)}>+</button>
    </span>
  )
}

function Pick({ checked, onChange, name, cost, text }: {
  checked: boolean; onChange: (on: boolean) => void; name: string; cost?: string | null; text?: string | null
}) {
  return (
    <label className="cs-pick" title={text ?? undefined}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span>{name}{text && <small className="cs-pick-text">{text}</small>}</span>
      {cost && <span className="cs-cost">{cost}</span>}
    </label>
  )
}

/** A hint's text, with **bold** and [[a count]] coloured by how many are left: good at 0, bad below it. */
function Marked({ text, left }: { text: string; left: number | null }) {
  const tone = left === 0 ? 'ok' : left !== null && left < 0 ? 'bad' : undefined
  return <>{text.split(/(\*\*.+?\*\*|\[\[.+?\]\])/).map((part, i) => {
    if (part.startsWith('**')) return <b key={i}>{part.slice(2, -2)}</b>
    if (part.startsWith('[[')) return <b key={i} className={tone}>{part.slice(2, -2)}</b>
    return part
  })}</>
}

/** The control for one field, by its type. A field that names a row is a list to choose from, or to write your own. */
function Control({ input: i, id, at }: { input: Input; id: string; at: Editing }) {
  const { sheet, change, rules } = at
  const f = fieldOf(rules, i.field)
  const value = sheet[i.field]
  const set = (next: unknown) => change({ ...sheet, [i.field]: next })
  const names = rules.def.picks.find(p => p.field === i.field)?.names
  if (names && i.own) return (
    <>
      <input id={id} className="cs-in" list={`${id}-list`} maxLength={f.max} value={value}
        placeholder={i.placeholder} onChange={e => change(withPick(sheet, i.field, e.target.value, rules))} />
      <datalist id={`${id}-list`}>{names.map(n => <option key={n} value={n} />)}</datalist>
    </>
  )
  if (names) return (
    <select id={id} className="cs-in" value={value} onChange={e => change(withPick(sheet, i.field, e.target.value, rules))}>
      <option value="">Choose…</option>
      {value && !names.includes(value) && <option>{value}</option>}
      {names.map(n => <option key={n}>{n}</option>)}
    </select>
  )
  switch (f.type) {
    case 'choice': return (
      <select id={id} className="cs-in" value={value} onChange={e => set(e.target.value)}>
        {f.blank && <option value="">Choose…</option>}
        {f.options.map(o => <option key={o} value={o}>{String(f.optionRows[o]?.name ?? o)}</option>)}
      </select>
    )
    case 'flag': return (
      <select id={id} className="cs-in" value={value ? 'yes' : 'no'} onChange={e => set(e.target.value === 'yes')}>
        <option value="no">No</option><option value="yes">Yes</option>
      </select>
    )
    case 'int': return i.pick
      ? (
        <select id={id} className="cs-in" value={value} onChange={e => set(Number(e.target.value))}>
          {Array.from({ length: f.max - f.min + 1 }, (_, n) => <option key={n}>{n + f.min}</option>)}
        </select>
      )
      : <input id={id} type="number" min={f.min} className="cs-in" value={Number.isNaN(value) ? '' : value} onChange={e => set(e.target.valueAsNumber)} />
    default: return <input id={id} className="cs-in" value={value} maxLength={f.max} placeholder={i.placeholder} onChange={e => set(e.target.value)} />
  }
}

function ActionButton({ id, label, at }: { id: string; label: Text; at: Editing }) {
  const [picked, setPicked] = useState<Picked>()
  const press = () => {
    const next = withRoll(at.sheet, id, at.rules)
    at.change(next.sheet)
    setPicked(next.picked)
  }
  const { roll } = at.rules.actions[id]
  // What was rolled is gone once the player picks something else.
  const shown = picked && roll && at.sheet[roll.pick] === picked.name ? picked : undefined
  return (
    <>
      <button type="button" className="account-btn" disabled={!canAct(at.sheet, id, at.rules)} onClick={press}>{say(label, at.scope)}</button>
      {roll && (
        <p className="cs-budget" role="status">{shown && <>Rolled a <b>{shown.die}</b>, {shown.value}: <b>{shown.name}</b>.</>}</p>
      )}
    </>
  )
}

function Numbers({ block: b, at }: { block: Extract<Block, { type: 'numbers' }>; at: Editing }) {
  const { sheet, change, rules, scope } = at
  const f = fieldOf(rules, b.field)
  // The point-buy, when this is the field it buys.
  const points = rules.points?.field === b.field ? pointBuy(sheet, rules) : undefined
  const bonus = points && rules.points?.bonus
  const guided = at.guided && points !== undefined
  return (
    <>
      <div className="cs-attrs">
        {f.names.map(name => {
          const key = name.toLowerCase()
          return (
            <div className="cs-attr edit" key={name}>
              <Stepper label={name} value={sheet[b.field][key]} min={f.min} max={f.max} show={signed}
                canLower={guided ? canLower(sheet, name, rules) : undefined} canRaise={guided ? canRaise(sheet, name, rules) : undefined}
                onChange={n => change({ ...sheet, [b.field]: { ...sheet[b.field], [key]: n } })} />
              <small>{name} {b.nameHelp && <Help topic={`${b.nameHelp}:${name}`} sheet={sheet} label={name} rules={rules} />}</small>
              {bonus && points?.bonus === name && <span className="cs-bonus">{signed(bonus.by)} {say(b.chip, scope)}</span>}
            </div>
          )
        })}
      </div>
      {at.guided && points && (
        <div className="cs-array">
          <p aria-live="polite">{b.left} <b className={points.left === 0 ? 'cs-ok' : undefined}>{points.left}</b>
            {points.tooHigh && <span className="cs-warn"> {say(b.tooHigh, scope)}</span>}
          </p>
          {bonus && points.options.length > 1 && (
            <F label={say(b.bonusLabel, scope) ?? ''} topic={b.bonusHelp} at={at} className="cs-bonus-pick">{id => (
              <select id={id} className="cs-in" value={points.bonus ?? ''} onChange={e => change(withBonus(sheet, e.target.value || null, rules))}>
                <option value="">Choose…</option>
                {points.options.map(a => <option key={a} value={a}>{signed(bonus.by)} {a}</option>)}
              </select>
            )}</F>
          )}
        </div>
      )}
    </>
  )
}

/** What a pick offers, then what the player wrote for themselves. */
function Offers({ field, at }: { field: string; at: Editing }) {
  const { sheet, change, rules } = at
  const f = fieldOf(rules, field)
  const about = rules.items[field]
  const items = offeredItems(sheet, field, rules)
  const entries = sheet[field] as (string | Row)[]
  const nameOf = (e: string | Row) => (typeof e === 'string' ? e : String(e.name))
  const offered = new Set(items.map(i => i.name))
  const picked = new Set(entries.map(nameOf))
  const own = entries.filter(e => !offered.has(nameOf(e)))
  return (
    <>
      {items.map(i => (
        <Pick key={i.name} name={i.name} cost={sayRow(about?.tag, i)} text={sayRow(about?.text, i)} checked={picked.has(i.name)}
          onChange={on => change(withItem(sheet, field, i, on, rules))} />
      ))}
      {f.type === 'list'
        ? own.map(e => <Pick key={nameOf(e)} name={nameOf(e)} checked onChange={on => change(withItem(sheet, field, { name: nameOf(e) }, on, rules))} />)
        : own.length > 0 && (
          <RowsField field={f} rows={own as Row[]} error={at.error}
            change={next => change({ ...sheet, [field]: [...entries.filter(e => offered.has(nameOf(e))), ...next] })} />
        )}
    </>
  )
}

/** Picks a row of a table the GameSet lists, and adds it as an entry the player can edit. */
function AddFromTable({ add, field, at }: { add: AddFrom; field: string; at: Editing }) {
  const [picked, setPicked] = useState('')
  return (
    <div className="cs-add-from">
      <F label={add.label} topic={add.help} at={at}>{id => (
        <select id={id} className="cs-in" value={picked} onChange={e => setPicked(e.target.value)}>
          <option value="">Choose…</option>
          {tableOptions(at.sheet, add, at.rules).map((text, i) => <option key={i} value={i}>{text}</option>)}
        </select>
      )}</F>
      <button type="button" className="account-btn" disabled={picked === ''}
        onClick={() => { at.change(withTableRow(at.sheet, field, add, Number(picked), at.rules)); setPicked('') }}>{add.button}</button>
    </div>
  )
}

function EditBlock({ block: b, at }: { block: Block; at: Editing }) {
  const { sheet, change, rules, scope } = at
  const numberOf = (formula: string) => {
    const value = evaluate(formula, scope.value)
    return typeof value === 'number' ? value : null
  }
  switch (b.type) {
    case 'group': return (
      <div className="cs-section" id={b.id && `cs-${b.id}`} tabIndex={-1}><Inside section={b} at={at} /></div>
    )
    case 'inputs': return (
      <div className="cs-fields">
        {b.items.map(i => (
          <F key={i.field} label={i.label} topic={i.help} at={at} className={i.wide ? 'wide' : undefined} id={i.id}>
            {id => <Control input={i} id={id} at={at} />}
          </F>
        ))}
        {b.action && <div className="cs-f cs-actions"><ActionButton {...b.action} at={at} /></div>}
      </div>
    )
    case 'numbers': return <Numbers block={b} at={at} />
    case 'totals': return (
      <div className="cs-vitals">
        {b.items.map(t => {
          const value = numberOf(t.value)
          return (
            <div key={t.label} className="cs-vital">
              <small>{t.label} {t.help && <Help topic={t.help} sheet={sheet} label={t.label} rules={rules} />}</small>
              <b>{value === null ? '—' : t.signed ? signed(value) : value}</b>
              <div className="cs-derived">{say(t.note, scope)}</div>
            </div>
          )
        })}
      </div>
    )
    case 'hint': {
      const text = !b.when || holds(b.when, scope) ? say(b.text, scope) : null
      return text && <p className="cs-budget" aria-live={b.live ? 'polite' : undefined}><Marked text={text} left={b.left ? numberOf(b.left) : null} /></p>
    }
    case 'ranks': {
      const f = fieldOf(rules, b.field)
      const apart = new Set(f.groups.slice(1).flat())
      const budgeted = rules.ranks?.field === b.field
      const guided = at.guided && budgeted
      const grants = budgeted ? rankGrants(sheet, rules) : []
      const max = topRank(sheet, b.field, rules)
      return (
        <div className="cs-skills">
          {f.names.map(name => (
            <div key={name} className={`cs-skill${apart.has(name) ? ' apart' : ''}`}>
              <span>{name}{grants.filter(g => g.name === name).map(g => <span key={g.from} className="cs-bonus cs-given">+{g.ranks} {g.from}</span>)}</span>
              <Stepper label={name} value={sheet[b.field][name] ?? 0} min={f.min} max={max}
                canLower={guided ? canLowerRank(sheet, name, rules) : undefined} canRaise={guided ? canRaiseRank(sheet, name, rules) : undefined}
                onChange={n => change({ ...sheet, [b.field]: { ...sheet[b.field], [name]: n } })} />
            </div>
          ))}
        </div>
      )
    }
    case 'prose': return (
      <F label={b.label} topic={b.help} at={at}>{id => (
        <textarea id={id} className="cs-in" rows={b.lines} value={sheet[b.field]} onChange={e => change({ ...sheet, [b.field]: e.target.value })} />
      )}</F>
    )
    case 'action': return <div><ActionButton id={b.id} label={b.label} at={at} /></div>
    case 'rows': {
      const { columns } = fieldOf(rules, b.field)
      const rows = sheet[b.field] as Row[]
      const set = (next: Row[]) => change({ ...sheet, [b.field]: next })
      return (
        <>
          {rows.map((row, i) => (
            <div key={i} className="cs-attack">
              {columns.map(c => {
                const { help, placeholder } = b.columns[c.id] ?? {}
                const value = row[c.id]
                const patch = (next: string | number) => set(rows.map((x, j) => (j === i ? { ...x, [c.id]: next } : x)))
                return (
                  <F key={c.id} label={c.label} topic={help} at={at}>{id => (c.type === 'int'
                    ? <input id={id} type="number" min={c.min} className="cs-in" value={Number.isNaN(value) ? '' : value} onChange={e => patch(e.target.valueAsNumber)} />
                    : <input id={id} className="cs-in" placeholder={placeholder} value={value} maxLength={c.max} onChange={e => patch(e.target.value)} />
                  )}</F>
                )
              })}
              <button type="button" className="account-btn" onClick={() => set(rows.filter((_, j) => j !== i))}>Remove {b.one} {i + 1}</button>
            </div>
          ))}
          <div><button type="button" className="account-btn" onClick={() => set([...rows, blankRow(columns)])}>Add {b.one}</button></div>
          {b.add && <AddFromTable add={b.add} field={b.field} at={at} />}
        </>
      )
    }
    case 'slots': {
      const filled = sheet[b.field] as string[]
      const slots = Array.from({ length: Math.max(numberOf(b.count) ?? 0, filled.length) }, (_, i) => filled[i] ?? '')
      return (
        <div className="cs-slot-edit">
          {slots.map((name, i) => (
            <div className="cs-f" key={i}>
              <label className="cs-flabel" htmlFor={`cs-${b.field}-${i}`}>{b.one} {i + 1}</label>
              <select id={`cs-${b.field}-${i}`} className="cs-in" value={name}
                onChange={e => change({ ...sheet, [b.field]: slots.map((x, j) => (j === i ? e.target.value : x)).filter(Boolean) })}>
                <option value="">Empty</option>
                {fieldOf(rules, b.field).options.map(o => <option key={o}>{o}</option>)}
              </select>
            </div>
          ))}
        </div>
      )
    }
    case 'offers': return <Offers field={b.field} at={at} />
    case 'line': return <Line block={b} scope={scope} />
    case 'entries': return <Entries block={b} {...at} />
  }
  return null // The rest only show a sheet, and sheetScreen.ts refuses them here.
}

/** A heading with its help, then its blocks. */
function Inside({ section: s, at }: { section: Section; at: Editing }) {
  const title = say(s.title, at.scope) ?? ''
  const sub = say(s.sub, at.scope)
  return (
    <>
      <h2>
        {title}{sub && <> <span className="cs-sub">{sub}</span></>}
        {s.help && <> <Help topic={s.help} sheet={at.sheet} label={s.helpLabel ?? title} rules={at.rules} /></>}
      </h2>
      {s.blocks.map((b, i) => <EditBlock key={i} block={b} at={at} />)}
    </>
  )
}

export default function SheetEdit({ sheet, change, error, portrait, rules = sheetRules() }: {
  sheet: CharacterSheet; change: Change; error: string; portrait: ReactNode; rules?: SheetRules
}) {
  const { levels } = rules.def
  const scope = scopeOf(sheet, rules)
  const guided = isGuided(sheet, rules)
  const at: Editing = { sheet, change, rules, scope, guided, error }

  return (
    <div className="cs">
      {guided && rules.steps.length > 0 && <Steps sheet={sheet} rules={rules} />}

      <section className="cs-panel cs-character" aria-label="Character">
        <div className="cs-identity">
          <div className="cs-name-row">
            <F label="Name" topic="name" at={at}>{id => (
              <input id={id} className="cs-in" value={sheet.name} maxLength={80} onChange={e => change({ ...sheet, name: e.target.value })} />
            )}</F>
            <F label="Level" topic="level" at={at}>{id => (
              <select id={id} className="cs-in" value={sheet.level} onChange={e => change({ ...sheet, level: Number(e.target.value) })}>
                {Array.from({ length: levels.max - levels.min + 1 }, (_, i) => i + levels.min).map(n => <option key={n}>{n}</option>)}
              </select>
            )}</F>
          </div>
          {rules.edit.identity.map((b, i) => <EditBlock key={i} block={b} at={at} />)}
        </div>

        {portrait}
      </section>

      <div className="cs-layout">
        {rules.edit.columns.map((panels, c) => (
          <div key={c} className="cs-stack">
            {panels.filter(p => !p.when || holds(p.when, scope)).map(p => (
              <section key={p.label} className="cs-panel" aria-label={p.label} id={p.id && `cs-${p.id}`} tabIndex={p.id ? -1 : undefined}>
                <Inside section={p} at={at} />
              </section>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
