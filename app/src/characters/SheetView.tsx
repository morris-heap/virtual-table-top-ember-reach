// The read-only character sheet (docs/mockups/character-sheet-ui.html). The GameSet lays it out (`view` in
// data/gamesets/<id>/screen.json, VTTER-255); this draws each kind of block and names no game's fields.
import { Fragment, useState, type ReactNode } from 'react'
import { evaluate } from '../../../api/src/sheet-formula.ts'
import { workedAttack, type Attack } from '../engine/equipment.ts'
import { rowRolls } from '../engine/playSheet.ts'
import { itemNamed, marksOf, scopeOf, signed, topRank, type CharacterSheet, type Row } from '../engine/sheet.ts'
import { fieldOf, sheetRules, type Block, type SheetRules } from '../engine/sheetScreen.ts'
import { holds, say, sayRow, type Scope } from '../engine/sheetText.ts'
import { Entries, Equipment, Line } from './SheetParts.tsx'
import TagList from './TagList.tsx'

/** Keeps a roll like "1d20 + 1" on one line inside a narrow table cell. */
const nb = (text: string) => text.replace(/ /g, '\u00a0')

function Dots({ rank, max }: { rank: number; max: number }) {
  return (
    <span className="cs-dots" role="img" aria-label={`rank ${rank} of ${max}`}>
      {Array.from({ length: max }, (_, i) => <span key={i} className={i < rank ? '' : 'off'}>●</span>)}
    </span>
  )
}

function Vital({ label, value, max, note }: { label: string; value: string | number; max?: number | null; note?: string }) {
  const pct = typeof value === 'number' && max ? Math.max(0, Math.min(100, (value / max) * 100)) : null
  return (
    <div className="cs-vital">
      <small>{label}</small>
      <b>{value}{max != null && <span className="cs-max"> / {max}</span>}</b>
      {pct !== null && <div className="cs-bar"><i style={{ width: `${pct}%` }} /></div>}
      {note && <div className="cs-derived">{note}</div>}
    </div>
  )
}

/** Rows of names: the first group reads down each column, and the others follow in rows of their own. */
function rankRows([first = [], ...others]: string[][], perRow: number): string[][] {
  const deep = Math.ceil(first.length / perRow)
  const across = (names: string[]) =>
    Array.from({ length: Math.ceil(names.length / perRow) }, (_, r) => names.slice(r * perRow, (r + 1) * perRow))
  return [
    ...Array.from({ length: deep }, (_, r) => Array.from({ length: perRow }, (_, c) => first[c * deep + r]).filter(Boolean)),
    ...others.flatMap(across),
  ]
}

/** Draws a practice roll of one row of a table (VTTER-89): its place in the list, what it is called and how to close it. */
export type Practice = (row: number, name: string, close: () => void) => ReactNode

interface Drawn { sheet: CharacterSheet; rules: SheetRules; scope: Scope; practice?: Practice }

const numberOf = (formula: string, scope: Scope) => {
  const value = evaluate(formula, scope.value)
  return typeof value === 'number' ? value : null
}

function Table({ block: b, sheet, rules, practice }: { block: Extract<Block, { type: 'table' }> } & Drawn) {
  const [trying, setTrying] = useState<number | null>(null)
  const { columns } = fieldOf(rules, b.field)
  const attacks = rules.def.equipment?.attacks?.field === b.field
  const rows = sheet[b.field] as Attack[]
  const centred = (id: string) => (b.centre.includes(id) ? 'c' : undefined)
  if (rows.length === 0) return <p className="cs-muted">{b.empty}</p>
  const rolls = (row: Attack) => !!practice && rowRolls(b, row, rules)
  const name = (i: number) => String(rows[i][columns[0].id] || `row ${i + 1}`)
  const any = rows.some(rolls)
  return (
    <>
      <div className="cs-scroll">
        <table>
          <thead><tr>
            {any && <th><span className="sr-only">Try it</span></th>}
            {columns.map(c => <th key={c.id} className={centred(c.id)}>{c.label}</th>)}
          </tr></thead>
          <tbody>{rows.map((row, i) => {
            const { shown, tags, warnings } = attacks ? workedAttack(sheet, row, rules) : { shown: row as Row, tags: [], warnings: [] }
            // What a worked-out attack's properties say, and any number typed over, get a line of their own under it.
            const more = tags.length > 0 || warnings.length > 0
            return (
              <Fragment key={i}>
                <tr>
                  {any && (
                    <td className="c">
                      {rolls(row) && (
                        <button type="button" className={`chip${trying === i ? ' active' : ''}`} aria-expanded={trying === i} aria-label={`Roll ${name(i)}`}
                          onClick={() => setTrying(trying === i ? null : i)}>Roll</button>
                      )}
                    </td>
                  )}
                  {columns.map(c => {
                    const value = shown[c.id]
                    return <td key={c.id} className={centred(c.id)}>{centred(c.id) && typeof value === 'string' ? nb(value) || '—' : value}</td>
                  })}
                </tr>
                {more && (
                  <tr className="cs-more">
                    <td colSpan={columns.length + (any ? 1 : 0)}>
                      <div>
                        {tags.length > 0 && <TagList tags={tags} name={name(i)} />}
                        {warnings.map(w => <small key={w} className="cs-differs">{w}</small>)}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}</tbody>
        </table>
      </div>
      {trying !== null && rows[trying] && rolls(rows[trying]) && <Fragment key={trying}>{practice!(trying, name(trying), () => setTrying(null))}</Fragment>}
    </>
  )
}

function ViewBlock({ block: b, ...at }: { block: Block } & Drawn) {
  const { sheet, rules, scope } = at
  switch (b.type) {
    case 'group': return (
      <div>
        <h2>{say(b.title, scope)}</h2>
        {b.blocks.map((x, i) => <ViewBlock key={i} block={x} {...at} />)}
      </div>
    )
    case 'facts': return (
      <div className="cs-fields">
        {b.fields.map(f => (
          <div className="cs-field" key={f}><span className="cs-label">{fieldOf(rules, f).label}</span><span>{sheet[f] === '' ? '—' : sheet[f]}</span></div>
        ))}
      </div>
    )
    case 'quote': return (
      <div className="cs-field">
        <span className="cs-label">{fieldOf(rules, b.field).label}</span>
        <span className="cs-quote">{sheet[b.field] ? `“${sheet[b.field]}”` : '—'}</span>
      </div>
    )
    case 'numbers': {
      const marks = marksOf(sheet, rules)
      return (
        <div className="cs-attrs">
          {fieldOf(rules, b.field).names.map(name => {
            const mark = Object.hasOwn(marks, name) ? marks[name] : undefined
            return (
              <div key={name} className={`cs-attr${mark ? ' marked' : ''}`} title={mark?.title}>
                <b>{signed(sheet[b.field][name.toLowerCase()])}</b><small>{name}{mark ? ` · ${mark.text}` : ''}</small>
              </div>
            )
          })}
        </div>
      )
    }
    case 'totals': return (
      <div className="cs-vitals">
        {b.items.map(t => {
          const value = numberOf(t.value, scope)
          return (
            <Vital key={t.label} label={t.label} value={value === null ? '—' : t.signed ? signed(value) : value}
              max={t.max ? numberOf(t.max, scope) : undefined} note={say(t.note, scope) ?? undefined} />
          )
        })}
      </div>
    )
    case 'slots': {
      const filled = sheet[b.field] as string[]
      const marks = rules.marks?.field === b.field ? marksOf(sheet, rules) : {}
      return (
        <div className="cs-slots">
          {Array.from({ length: Math.max(numberOf(b.count, scope) ?? 0, filled.length) }, (_, i) => {
            const name = filled[i]
            // At the table one can be taken before it is known which it is.
            return name !== undefined
              ? <div key={i} className="cs-slot on">✕ <b>{name || '?'}</b>{Object.hasOwn(marks, name) && ` · ${marks[name].text}`}</div>
              : <div key={i} className="cs-slot">○ {b.empty}{i === filled.length ? b.next : ''}</div>
          })}
        </div>
      )
    }
    case 'pips': return (
      <div className="cs-death">{b.label}{' '}
        {Array.from({ length: fieldOf(rules, b.field).max }, (_, i) => {
          const on = i < sheet[b.field]
          return <span key={i} className={`cs-pip${on ? ' on' : ''}`} role="img" aria-label={on ? b.on : b.off} />
        })}
      </div>
    )
    case 'ranks': {
      const { groups } = fieldOf(rules, b.field)
      const apart = new Set(groups.slice(1).flat())
      const max = topRank(sheet, b.field, rules)
      const rank = (name: string): number => sheet[b.field][name] ?? 0
      return (
        <div className="cs-scroll">
          <table className="cs-skill-table">
            <thead><tr>{Array.from({ length: b.perRow }, (_, c) => (
              <Fragment key={c}><th>{b.heads[0]}</th><th className="c">{b.heads[1]}</th></Fragment>
            ))}</tr></thead>
            <tbody>
              {rankRows(groups, b.perRow).map((row, r) => (
                <tr key={r}>{row.map(name => (
                  <Fragment key={name}>
                    <td className={apart.has(name) ? 'apart' : undefined}>{name}</td>
                    <td className="c rank"><Dots rank={rank(name)} max={max} /> <span className="sr-only">{rank(name)}</span></td>
                  </Fragment>
                ))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    case 'line': return <Line block={b} scope={scope} />
    case 'entries': return <Entries block={b} {...at} />
    case 'text': {
      const written = b.fields.filter(f => sheet[f])
      if (written.length === 0) return b.empty && <p className="cs-muted">{b.empty}</p>
      return <>{written.map(f => <p key={f} className={b.quiet ? 'cs-muted' : 'cs-pre'}>{sheet[f]}</p>)}</>
    }
    case 'equipment': return <Equipment empty={b.empty} sheet={sheet} rules={rules} />
    case 'table': return <Table block={b} {...at} />
    case 'items': {
      const names = sheet[b.field] as string[]
      const about = rules.items[b.field]
      const lead = b.lead && say(b.lead.title, scope)
      if (names.length === 0 && !b.lead) return <p className="cs-muted">{b.empty}</p>
      return (
        <ul className="cs-list">
          {lead && <li><b>{lead}</b>{' '}{say(b.lead!.text, scope)}</li>}
          {names.map(name => {
            const item = itemNamed(sheet, b.field, name, rules)
            const tag = sayRow(about?.tag, item)
            return <li key={name}><b>{name}.</b>{tag && <span className="cs-tag">{tag}</span>} {sayRow(about?.text, item)}</li>
          })}
          {!lead && names.length === 0 && <li className="cs-muted">{b.empty}</li>}
        </ul>
      )
    }
  }
  return null // The rest fill a sheet in, and sheetScreen.ts refuses them here.
}

export default function SheetView({ sheet, portrait, rules = sheetRules(), practice }: {
  sheet: CharacterSheet; portrait: ReactNode; rules?: SheetRules; practice?: Practice
}) {
  const scope = scopeOf(sheet, rules)
  const at = { sheet, rules, scope, practice }
  return (
    <div className="cs">
      <section className="cs-panel cs-character" aria-label="Character">
        <div className="cs-identity">
          <div className="cs-name-row">
            <h1>{sheet.name}</h1>
            <span className="cs-level">Level {sheet.level}</span>
          </div>
          {rules.view.identity.map((b, i) => <ViewBlock key={i} block={b} {...at} />)}
        </div>

        {portrait}
      </section>

      <div className="cs-layout">
        {rules.view.columns.map((panels, c) => (
          <div key={c} className="cs-stack">
            {panels.filter(p => !p.when || holds(p.when, scope)).map(p => {
              const sub = say(p.sub, scope)
              return (
                <section key={p.label} className="cs-panel" aria-label={p.label}>
                  <h2>{say(p.title, scope)}{sub && <> <span className="cs-sub">{sub}</span></>}</h2>
                  {p.blocks.map((b, i) => <ViewBlock key={i} block={b} {...at} />)}
                </section>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
