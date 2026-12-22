// The log at a Game's table (VTTER-88, docs/adr/0010-friend-chat.md, "Chat at a Game's table"): members' messages and what
// happened at the table. Pure: the store does the I/O and the handler decides who may read. What a line says about a game
// comes from the Game's GameSet (its token rules and its live properties), never from a word written here.
import { liveDefinition, type LiveProp, type LiveValue } from './live-props.ts'
import type { Counts, TokensDef } from './tokens.ts'

export type LogEntryType = 'message' | 'event'

/** An entry as stored. `from` is the Cognito id of whoever wrote it or made the change: storage only, never returned. */
export interface LogRecord {
  /** `<ISO time>#<8 hex>`, the same shape as a chat message's id: sorts by time, and is the paging cursor. */
  id: string
  type: LogEntryType
  from: string
  /** The author's name as it was when they wrote it. */
  author: string
  text: string
  createdAt: string
  hidden: boolean
  /** For the GM alone, such as dice they haven't shown. The handler never sends one to anyone else. */
  gmOnly?: true
}

export interface LogEntryView {
  id: string
  type: LogEntryType
  mine: boolean
  author: string
  text: string
  createdAt: string
  hidden?: true
  gmOnly?: true
}

/** Built field by field so no Cognito id rides along. A hidden message's text reaches only the GM. */
export function toLogView(e: LogRecord, me: string, gm: boolean): LogEntryView {
  return {
    id: e.id, type: e.type, mine: e.from === me, author: e.author, text: e.hidden && !gm ? '' : e.text, createdAt: e.createdAt,
    ...(e.hidden ? { hidden: true as const } : {}),
    ...(e.gmOnly ? { gmOnly: true as const } : {}),
  }
}

/** How much there is of a value, to tell when it went up: a number, a list's filled places, or a flag that is set. */
function amount(v: LiveValue | undefined): number {
  if (typeof v === 'number') return v
  if (Array.isArray(v)) return v.filter(x => x !== '').length
  return v === true ? 1 : 0
}

/** The lines a change to one character adds: one for each property whose GameSet words a gain (`logGain`) and that went up. */
export function gainLines(
  name: string, before: Record<string, LiveValue>, after: Record<string, LiveValue>, gameSet: string,
  properties: LiveProp[] = liveDefinition(gameSet).character,
): string[] {
  return properties.filter(p => p.logGain && amount(after[p.id]) > amount(before[p.id])).map(p => `${name} ${p.logGain}`)
}

/** Who drew what when tokens were dealt: "Ash drew 1 white, 2 red; Bryn drew 3 white", or '' when nobody drew. */
export function drawLine(def: TokensDef, before: Record<string, Counts>, after: Record<string, Counts>, names: Record<string, string>): string {
  return Object.entries(names).flatMap(([id, name]) => {
    const drawn = def.prop.colours.flatMap(c => {
      const n = (after[id]?.[c.id] ?? 0) - (before[id]?.[c.id] ?? 0)
      return n > 0 ? [`${n} ${c.label.toLowerCase()}`] : []
    })
    return drawn.length ? [`${name} drew ${drawn.join(', ')}`] : []
  }).join('; ')
}
