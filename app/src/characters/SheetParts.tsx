// Blocks that read the same on the sheet and in its editor (screen.json, engine/sheetScreen.ts). They name no game's fields.
import { pickEntries, type CharacterSheet } from '../engine/sheet.ts'
import type { Block, SheetRules } from '../engine/sheetScreen.ts'
import { holds, say, sayRow, type Scope } from '../engine/sheetText.ts'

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
