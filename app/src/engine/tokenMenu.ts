// What a token does (VTTER-374): the uses its stack opens, sorted for one colour, and which fight actions are those uses. Pure. What
// can be done, and why not, is the API's to say (`why`, api/src/token-menu.ts), and the words are the GameSet's, so nothing here names
// a colour or a rule.
import { potPays, spendPays, type Counts, type TokensDef } from '../../../api/src/tokens.ts'
import type { FightView } from './gameset/fight.ts'

export interface TokenOption {
  key: string
  label: string
  about?: string
  /** Why it can't be done now. */
  why?: string
  /** The fight action that does it. */
  action?: string
  /** What to ask for away from a fight. */
  use?: { from: 'spend' | 'menu'; id: string }
}

type Why = Record<string, string> | undefined

/** Sent nothing about them, none can be had. */
const whyOf = (why: Why, key: string) => (why === undefined ? 'Not possible now' : Object.hasOwn(why, key) ? why[key] : undefined)
const usableFirst = (options: TokenOption[]) => [...options].sort((a, b) => Number(a.why !== undefined) - Number(b.why !== undefined))

const option = (why: Why, o: Omit<TokenOption, 'why'>): TokenOption => {
  const no = whyOf(why, o.key)
  return no === undefined ? o : { ...o, why: no }
}

/** Everything one colour is for, what can be done first. `pays` is the dearer colour that pays for it, with none of its own held, and `never` why it can't be bet. */
export function tokenOptions(def: TokensDef, colour: string, held: Counts, why: Why): { spend: TokenOption[]; gamble: TokenOption[]; pays?: string; never?: string } {
  const { prop, spend, menu, bet } = def
  const items = spend.items.filter(i => i.colour === undefined || i.colour === colour)
  const rule = Object.hasOwn(bet.colours, colour) ? bet.colours[colour] : undefined
  const pays = prop.colours.some(c => c.id === colour) && !held[colour] ? potPays(prop, held, colour) : undefined
  return {
    spend: usableFirst(colour === prop.apart?.id
      ? menu.items.map(i => option(why, { key: `menu:${i.id}`, label: i.label, about: i.text, action: i.action, use: { from: 'menu', id: i.id } }))
      : items.map(i => option(why, { key: `spend:${i.id}`, label: i.effect, ...(i.action && i.hint ? { about: i.hint } : {}), action: i.action, use: { from: 'spend', id: i.id } }))),
    gamble: !rule || rule.spendOnly ? [] : [
      option(why, { key: `bet:${colour}`, label: bet.label, about: rule.text, action: rule.action }),
      ...(rule.also ?? []).map((a, i) => option(why, { key: `bet:${colour}:${i}`, label: a.label, action: a.action })),
    ],
    ...((!rule || rule.spendOnly) && bet.none !== undefined ? { never: bet.none } : {}),
    ...(pays && items.some(i => spendPays(prop, held, i)) ? { pays: prop.colours.find(c => c.id === pays)!.label } : {}),
  }
}

/** The ways to stake everything: your own, and everyone's only while it can be done. */
export function allInOptions({ allIn, crewAllIn }: TokensDef, why: Why): TokenOption[] {
  const own = option(why, { key: 'allIn', label: allIn.label, about: allIn.text, action: allIn.action })
  const crew = crewAllIn && option(why, { key: 'crewAllIn', label: crewAllIn.label, about: crewAllIn.text, action: crewAllIn.action })
  return [own, ...(crew && crew.why === undefined ? [crew] : [])]
}

/** The fight actions the tokens' own menu does. */
const menuActions = ({ spend, menu, bet, allIn, crewAllIn }: TokensDef): Set<string> => new Set([
  ...[...spend.items, ...menu.items, allIn, ...(crewAllIn ? [crewAllIn] : [])].flatMap(u => u.action ?? []),
  ...Object.values(bet.colours).flatMap(c => [...(c.action ? [c.action] : []), ...(c.also ?? []).map(a => a.action)]),
])

/**
 * The fight without what this member's tokens do, which is offered beside the tokens and nowhere else. Anyone else they play for
 * keeps theirs, and so does an answer to what the fight waits for.
 */
export function withoutTokens(view: FightView, def: TokensDef | undefined, own: string | undefined): FightView {
  if (!def || own === undefined || view.waiting) return view
  const theirs = menuActions(def)
  const keep = (a: { entity: string; action: string }) => a.entity !== own || !theirs.has(a.action)
  return { ...view, can: { ...view.can, actions: view.can.actions.filter(keep), ...(view.can.blocked ? { blocked: view.can.blocked.filter(keep) } : {}) } }
}
