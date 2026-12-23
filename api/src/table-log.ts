// The log at a Game's table (VTTER-88, docs/adr/0010-friend-chat.md, "Chat at a Game's table"): members' messages and what
// happened at the table. Pure: the store does the I/O and the handler decides who may read. What a line says about a game
// comes from the Game's GameSet (its token rules and its live properties), never from a word written here.
import { liveDefinition, type LiveProp, type LiveValue } from './live-props.ts'
import type { Tone } from '../../app/src/engine/roller.ts'
import type { Counts, TokensDef } from './tokens.ts'

export type LogEntryType = 'message' | 'event' | 'roll'

/** A roll as the log keeps it (VTTER-228): what was rolled, its dice, and what it came to. */
export interface RollCard {
  who: string
  /** What was rolled, such as "Insight (Wits + Insight)". '' for dice thrown freely. */
  what: string
  dice: { sides: number; faces: number[]; name?: string; minus?: true }[]
  added: { label: string; value: number }[]
  total: number
  /** The first die's face, when the GameSet has a degree for that face alone. */
  natural?: number
  /** For the GM alone: what it was for, the target, and how it came out. `toLogView` gives it to nobody else. */
  result?: { label: string; dc: number; degree: string; tone: Tone }
}

/** A roll in words, for anything that shows no card: "Ana: free roll, 2d6 + 1d20: 3, 5, 17 = 25". It never says how it came out. */
export function rollLine(r: RollCard): string {
  const dice = r.dice.map((d, i) => `${i ? (d.minus ? ' - ' : ' + ') : ''}${d.faces.length}d${d.sides}`).join('')
  const added = r.added.map(a => ` ${a.value < 0 ? '-' : '+'} ${Math.abs(a.value)}`).join('')
  const faces = r.dice.flatMap(d => d.faces)
  return `${r.who}: ${r.what || 'free roll'}, ${dice}${added}: ${faces.join(', ')}${faces.length > 1 || added ? ` = ${r.total}` : ''}`
}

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
  /** The card, on a roll. */
  roll?: RollCard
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
  roll?: RollCard
}

/** A roll's card, copied field by field. How it came out goes to the GM alone. */
const cardView = (r: RollCard, gm: boolean): RollCard => ({
  who: r.who, what: r.what, total: r.total,
  dice: r.dice.map(d => ({ sides: d.sides, faces: [...d.faces], ...(d.name === undefined ? {} : { name: d.name }), ...(d.minus ? { minus: true as const } : {}) })),
  added: r.added.map(a => ({ label: a.label, value: a.value })),
  ...(r.natural === undefined ? {} : { natural: r.natural }),
  ...(gm && r.result ? { result: { label: r.result.label, dc: r.result.dc, degree: r.result.degree, tone: r.result.tone } } : {}),
})

/** Built field by field so no Cognito id rides along. A hidden message's text reaches only the GM. */
export function toLogView(e: LogRecord, me: string, gm: boolean): LogEntryView {
  return {
    id: e.id, type: e.type, mine: e.from === me, author: e.author, text: e.hidden && !gm ? '' : e.text, createdAt: e.createdAt,
    ...(e.hidden ? { hidden: true as const } : {}),
    ...(e.gmOnly ? { gmOnly: true as const } : {}),
    ...(e.roll ? { roll: cardView(e.roll, gm) } : {}),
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
