// What everyone at the table holds (VTTER-264): one row for each character, then each group of foes, then the pot. Pure. The
// API decides what this member is sent; these only gather it. Which rows and stacks there are comes from the GameSet: its token
// rules, and the hands a fight's view holds. So a game with neither has no rows, and nothing here names a colour or a pot.
import { tokensDefinition } from '../../../api/src/tokens.ts'
import type { FightView, Game, LiveView } from '../api/types.ts'
import { memberName } from './game.ts'
import { inShort, liveDefinition, tokenCount, tokensOf } from './live.ts'
import { barTurns, whenText } from './turnBar.ts'

export interface Stack { id: string; label: string; tint?: { background: string; text: string }; n: number }

export interface HoldRow {
  key: string
  name: string
  /** The person who plays it, or `you`. */
  by?: string
  /** This member's own: their character, or for the GM the foes and the pot. */
  own: boolean
  /** Its sheet opens from its name. */
  characterId?: string
  /** The fighters whose cards these are. */
  who: string[]
  /** When its next turn comes, in words. */
  when?: string
  hand?: FightView['hands'][number]
  tokens?: { label: string; stacks: Stack[]; total: number; max: number | null }
}

/**
 * The pot, as this member may see it: a pot of tokens is everyone's to see and the GM's to change, and one that is a
 * number is the GM's alone. A number is one stack with no colour of its own.
 */
export function potOf(live: LiveView | null) {
  const def = live ? tokensDefinition(live.gameSet) : undefined
  const prop = def?.pot
  if (!live || !def || !prop || (prop.type !== 'tokens' && !live.canSetTable)) return null
  const value = live.table[prop.id]
  const held = prop.type === 'tokens' ? tokensOf(value) : undefined
  const stacks: Stack[] = held
    ? prop.colours.map(c => ({ id: c.id, label: c.label, tint: c.tint, n: held[c.id] ?? 0 }))
    : [{ id: '', label: prop.label, n: typeof value === 'number' ? value : 0 }]
  return { def, prop, live, held, stacks, total: stacks.reduce((n, s) => n + s.n, 0), edit: live.canSetTable }
}

/** What every character holds together, where the GameSet has a name for it (VTTER-369), to weigh against the pot. */
export function heldTogether(live: LiveView | null): { label: string; n: number } | null {
  const def = live ? tokensDefinition(live.gameSet) : undefined
  if (!live || !def?.total) return null
  return { label: def.total.label, n: live.characters.reduce((n, c) => n + tokenCount(def.prop, tokensOf(c.state[def.prop.id])), 0) }
}

export function rowsOf(game: Pick<Game, 'members'>, live: LiveView | null): HoldRow[] {
  if (!live) return []
  const def = tokensDefinition(live.gameSet)
  const fight = live.fight && !live.fight.over ? live.fight : null
  const turns = fight ? barTurns(fight.order) : []
  const membersOf = (h: FightView['hands'][number]) => h.members ?? [h.key]
  const when = (who: string[]) => {
    const next = turns.find(t => t.who.some(id => who.includes(id)))
    return next ? { when: whenText(next) } : {}
  }
  const characters = live.characters.map((c): HoldRow => {
    const from = game.members.find(m => m.character?.id === c.characterId)
    const hand = fight?.hands.find(h => membersOf(h).includes(c.characterId))
    const held = def ? tokensOf(c.state[def.prop.id]) : {}
    return {
      key: `holds ${c.characterId}`, name: from?.character?.name ?? 'A character', own: !!from?.mine, characterId: c.characterId, who: [c.characterId],
      ...(from ? { by: from.mine ? 'you' : memberName(from) } : {}),
      ...(hand ? { hand, ...when([c.characterId]) } : {}),
      ...(def ? {
        tokens: {
          label: def.prop.label, total: tokenCount(def.prop, held), max: c.max[def.prop.id] ?? null,
          stacks: [...def.prop.colours, ...(def.prop.apart ? [def.prop.apart] : [])].map(x => ({ id: x.id, label: x.label, tint: x.tint, n: held[x.id] ?? 0 })),
        },
      } : {}),
    }
  }).filter(r => r.hand || r.tokens)
  const inPlay = (id: string) => fight?.entities.some(e => e.id === id && e.inPlay)
  const others = (fight?.hands ?? []).filter(h => !characters.some(r => r.hand === h) && membersOf(h).some(inPlay)).map((hand): HoldRow => ({
    key: `holds ${hand.key}`, name: hand.names, own: hand.mine, who: membersOf(hand), hand, ...when(membersOf(hand)),
  }))
  const pot = potOf(live)
  return [
    ...characters, ...others,
    ...(pot ? [{ key: 'holds pot', name: 'Game Master', own: pot.edit, who: [], tokens: { label: pot.prop.label, stacks: pot.stacks, total: pot.total, max: null } }] : []),
  ]
}

/** One fighter or character on a row: what it has, what is on it, and whether it is out of the fight. */
export interface TableLine { id: string; name: string; values: { label: string; text: string }[]; marks: string[]; out: boolean }

/** One row of the Table panel (VTTER-312): a character, foes who act together, or the pot. */
export interface TableRow {
  key: string
  name: string
  by?: string
  when?: string
  characterId?: string
  /** On another side than the characters'. */
  hostile: boolean
  active: boolean
  lines: TableLine[]
  /** The cards and tokens it holds. */
  hold?: HoldRow
  /** The table's own value this row shows, for the pot. */
  pot?: string
}

const lower = (s: string) => s.toLowerCase()

/**
 * Everyone at the table, once each: every character, then the fighters who are nobody's character, those whose turns come
 * together on one row, then the pot. A fight's own word for a value or a condition adds to the character's; it never repeats it.
 */
export function tableRows(game: Pick<Game, 'members'>, live: LiveView | null): TableRow[] {
  if (!live) return []
  const { character: props } = liveDefinition(live.gameSet)
  const held = rowsOf(game, live)
  const entities = live.fight?.entities ?? []
  const lineOf = (e: FightView['entities'][number]): TableLine => ({ id: e.id, name: e.name, values: e.values, marks: e.conditions, out: !e.inPlay })
  const characters = live.characters.map((c): TableRow => {
    const from = game.members.find(m => m.character?.id === c.characterId)
    const name = from?.character?.name ?? 'A character'
    const hold = held.find(r => r.characterId === c.characterId)
    const e = entities.find(x => x.id === c.characterId)
    const fighting = e && lineOf(e)
    const short = inShort(props, c)
    const values = short.filter(v => !v.mark).map(({ label, text }) => ({ label, text }))
    const marks = short.filter(v => v.mark).map(v => v.text)
    return {
      key: c.characterId, name, characterId: c.characterId, hostile: false, active: e?.active ?? false, hold, when: hold?.when,
      ...(from ? { by: from.mine ? 'you' : memberName(from) } : {}),
      lines: [{
        id: c.characterId, name, out: fighting?.out ?? false,
        values: [...values, ...(fighting?.values ?? []).filter(v => !values.some(x => lower(x.label) === lower(v.label)))],
        marks: [...marks, ...(fighting?.marks ?? []).filter(m => !marks.some(x => lower(x) === lower(m)))],
      }],
    }
  })
  const foes: TableRow[] = []
  for (const e of entities) {
    if (characters.some(r => r.key === e.id)) continue
    const hold = held.find(r => r.characterId === undefined && r.who.includes(e.id))
    const together = hold && foes.find(r => r.hold === hold)
    if (together) {
      together.lines.push(lineOf(e))
      together.active ||= e.active
    } else foes.push({
      key: hold?.key ?? e.id, name: hold?.name ?? e.name, hostile: e.side !== live.fight!.sides[0], active: e.active, hold, when: hold?.when, lines: [lineOf(e)],
    })
  }
  const pot = potOf(live)
  return [
    ...characters, ...foes,
    ...(pot ? [{
      key: 'holds pot', name: 'Game Master', hostile: false, active: false, pot: pot.prop.id, hold: held.find(r => r.key === 'holds pot'),
      lines: [{ id: 'pot', name: 'Game Master', values: [{ label: pot.prop.label, text: String(pot.total) }], marks: [], out: false }],
    }] : []),
  ]
}

/** The key of the row that holds the first of these fighters to have one. */
export const rowFor = (rows: TableRow[], fighters: string[]) => rows.find(r => r.lines.some(l => fighters.includes(l.id)))?.key
