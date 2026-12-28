// Blocks that read the same on the sheet and in its editor (screen.json, engine/sheetScreen.ts). They name no game's fields.
import { carriedRow } from '../../../api/src/sheet-definition.ts'
import { itemName, itemsOn, itemTags, rowTags, wornOn } from '../engine/equipment.ts'
import { pickEntries, type CharacterSheet } from '../engine/sheet.ts'
import type { Block, SheetRules } from '../engine/sheetScreen.ts'
import { holds, say, sayRow, type Scope } from '../engine/sheetText.ts'
import TagList from './TagList.tsx'

export function Line({ block: b, scope }: { block: Extract<Block, { type: 'line' }>; scope: Scope }) {
  return (
    <div className="cs-gear-row">
      {b.items.map(i => <span key={i.label}><b>{i.label}:</b> {say(i.text, scope) ?? '—'}</span>)}
    </div>
  )
}

/** What the picked row holds in one column, such as what it lets the character do. Nothing when there is none. */
export function Entries({ block: b, sheet, rules, scope }: {
  block: Extract<Block, { type: 'entries' }>; sheet: CharacterSheet; rules: SheetRules; scope: Scope
}) {
  const entries = !b.when || holds(b.when, scope) ? pickEntries(sheet, b.pick, b.column, rules) : []
  if (entries.length === 0) return null
  const title = say(b.title, scope)
  return (
    <div>
      {title && <span className="cs-label">{title}</span>}
      <ul className="cs-list">
        {entries.map(e => {
          const tag = sayRow(b.tag, e)
          return <li key={e.name}><b>{e.name}.</b>{tag && <span className="cs-tag">{tag}</span>} {sayRow(b.text, e)}</li>
        })}
      </ul>
    </div>
  )
}

/** What the character wears and carries, each with its properties. */
export function Equipment({ empty, sheet, rules }: { empty: string; sheet: CharacterSheet; rules: SheetRules }) {
  const worn = wornOn(sheet, rules)
  const items = itemsOn(sheet, rules)
  if (!worn.length && !items.length) return empty ? <p className="cs-muted">{empty}</p> : null
  return (
    <ul className="cs-list cs-carried">
      {worn.map(({ table, row }) => (
        <li key={table.id}><b>{row.name}</b>{row.name !== table.label && <span className="cs-muted"> {table.label}</span>} <TagList tags={rowTags(rules, row)} name={row.name} /></li>
      ))}
      {items.map(item => {
        const name = itemName(rules, item)
        const kind = carriedRow(rules.def, item)?.name
        return (
          <li key={item.id}>
            <b>{name}</b>{item.count > 1 && ` ×${item.count}`}{kind && kind !== name && <span className="cs-muted"> {kind}</span>} <TagList tags={itemTags(rules, item)} name={name} />
          </li>
        )
      })}
    </ul>
  )
}
