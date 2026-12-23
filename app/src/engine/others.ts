// What everyone at the table holds (VTTER-264): one row for each character, then each group of foes, then the pot. Pure. The
// API decides what this member is sent; these only gather it. Which rows and stacks there are comes from the GameSet: its token
// rules, and the hands a fight's view holds. So a game with neither has no rows, and nothing here names a colour or a pot.
import { tokensDefinition } from '../../../api/src/tokens.ts'
import type { FightView, Game, LiveView } from '../api/types.ts'
import { memberName } from './game.ts'
import { tokenCount, tokensOf } from './live.ts'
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

/** The row with the cards of the first of these fighters who has one. */
export const rowFor = (rows: HoldRow[], fighters: string[]) => rows.find(r => r.hand && r.who.some(id => fighters.includes(id)))
