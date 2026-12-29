// What a character's player may do with each token they hold, now (VTTER-374). The GameSet's token rules (tokens.json) list the
// uses and name the fight action behind each, and the table engine says whether it can be taken, so a use that can't be had says
// why in the GameSet's words. Taking one from the menu does what it says: never "it won" or "it lost", which the dice decide.
// Pure, with an injected RNG, and nothing here names any one game.
import { actAlone, waysAlone, whyAlone, type AloneCharacter } from '../../app/src/engine/gameset/between.ts'
import { whyNot, type FightRules, type LiveShapes, type LiveValue } from '../../app/src/engine/gameset/fight.ts'
import type { Rng } from '../../app/src/engine/gameset/types.ts'
import type { Fight } from './fight.ts'
import { fail } from './sheet.ts'
import type { RollCard } from './table-log.ts'
import { priceOf, spendPays, type Counts, type TokensDef, type TokenUse } from './tokens.ts'

/** What each use is known by, the same to the app: `spend:heal`, `menu:legend`, `bet:white`, `bet:white:0`, `allIn`, `crewAllIn`. */
export type UseKey = string

interface Use {
  key: UseKey
  action?: string
  /** All there is to a use with no action: it is offered by itself. */
  hint?: string
  /** Why it can't be used outside a fight. */
  away?: string
  /** Outside a fight the token is taken, and the table applies it. */
  byTable?: boolean
  /** What it takes, where the character doesn't hold it. */
  short?: string
}

/** Every use the GameSet lists, with what the character lacks for it. */
function usesOf(def: TokensDef, held: Counts): Use[] {
  const { prop, spend, bet, allIn, crewAllIn, menu } = def
  const count = prop.colours.reduce((n, c) => n + (held[c.id] ?? 0), 0)
  const apart = prop.apart
  const none = (label: string) => `You have no ${label.toLowerCase()} to use`
  const few = (min: number) => (count < min ? `It takes at least ${min}` : undefined)
  const bets = [...prop.colours, ...(apart ? [apart] : [])].filter(c => Object.hasOwn(bet.colours, c.id)).flatMap(c => {
    const rule = bet.colours[c.id]!
    const short = (held[c.id] ?? 0) > 0 ? undefined : none(c.label)
    return [
      { key: `bet:${c.id}`, action: rule.action, away: bet.away, short },
      ...(rule.also ?? []).map((a, i) => ({ key: `bet:${c.id}:${i}`, action: a.action, away: bet.away, short })),
    ]
  })
  return [
    ...spend.items.map(i => ({
      key: `spend:${i.id}`, action: i.action, hint: i.hint, away: i.away, byTable: i.byTable,
      short: spendPays(prop, held, i) ? undefined : i.colour === undefined ? `It costs ${i.cost}` : `It takes a ${priceOf(def, i).toLowerCase()} or better`,
    })),
    ...(apart ? menu.items.map(i => ({ key: `menu:${i.id}`, action: i.action, hint: i.hint, away: i.away, byTable: i.byTable, short: (held[apart.id] ?? 0) > 0 ? undefined : none(apart.label) })) : []),
    ...bets,
    { key: 'allIn', action: allIn.action, away: allIn.away, short: few(allIn.min) },
    ...(crewAllIn ? [{ key: 'crewAllIn', action: crewAllIn.action, away: crewAllIn.away, short: few(crewAllIn.min) }] : []),
  ]
}

/** Something only a roll at the table settles, in a game with no fight action for it. */
const TOLD = 'The Game Master says how it went'

export interface TokenHolder {
  characterId: string
  held: Counts
  /** For the table engine: the character with nobody else about. */
  alone: AloneCharacter
}

/** Why the character can't take each use now, by its key. One that isn't here can be taken. */
export function tokenMenu(def: TokensDef, who: TokenHolder, rules?: FightRules, fight?: Fight): Record<UseKey, string> {
  const uses = usesOf(def, who.held)
  const actions = [...new Set(uses.flatMap(u => u.action ?? []))]
  const inFight = rules && fight?.state.entities.some(e => e.id === who.characterId) ? fight : undefined
  const waits = inFight?.pending ? 'Something else is waiting for an answer first' : undefined
  const not = !rules ? {} : inFight ? whyNot(rules, inFight, who.characterId, actions) : whyAlone(rules, who.alone, actions)
  const why = (u: Use): string | undefined => {
    if (u.action === undefined && u.hint !== undefined) return u.hint
    if (!inFight && u.away !== undefined) return u.away
    if (u.short !== undefined) return u.short
    if (inFight && waits) return waits
    const taken = u.key.startsWith('spend:') || u.key.startsWith('menu:')
    if (u.action === undefined || !rules) return taken ? undefined : TOLD
    if (!inFight && u.byTable) return undefined
    return Object.hasOwn(not, u.action) ? u.hint ?? not[u.action] : undefined
  }
  return Object.fromEntries(uses.flatMap(u => { const no = why(u); return no === undefined ? [] : [[u.key, no]] }))
}

/** What each use that can be taken outside a fight asks, by its key: the lists of answers to pick from, where they end differently. */
export function tokenWays(def: TokensDef, who: TokenHolder, why: Record<UseKey, string>, rules: FightRules, shapes: LiveShapes): Record<UseKey, string[][]> {
  const done = usesOf(def, who.held).filter(u => u.action !== undefined && !u.byTable && u.away === undefined && !Object.hasOwn(why, u.key))
  return Object.fromEntries(done.flatMap(u => { const ways = waysAlone(rules, who.alone, u.action!, shapes); return ways.length > 1 ? [[u.key, ways]] : [] }))
}

export interface UseOutcome {
  /** The live values the engine changed. Absent where the table applies it, and the token is only taken. */
  live?: Record<string, LiveValue>
  what: string
  cards: RollCard[]
}

/** Takes one use from the menu outside a fight, or where no fight action does it. */
export function useToken(def: TokensDef, req: TokenUse, who: TokenHolder & { name: string }, rng: Rng, rules?: FightRules, fight?: Fight, shapes?: LiveShapes): UseOutcome {
  const item = req.from === 'spend' ? def.spend.items.find(i => i.id === req.id) : def.menu.items.find(i => i.id === req.id)
  if (!item) return fail('No such use') as never
  const no = tokenMenu(def, who, rules, fight)[`${req.from}:${req.id}`]
  if (no !== undefined) fail(no)
  const label = 'effect' in item ? item.effect : item.label
  const what = `${req.from === 'spend' ? def.spend.label : def.menu.label}: ${label}`
  if (item.action !== undefined && rules && fight?.state.entities.some(e => e.id === who.characterId)) fail('In a fight, take it there')
  if (item.action === undefined || item.byTable || !rules) return { what, cards: [] }
  const alone = who.alone
  const take = (answers: string[]) => actAlone(rules, alone, { action: item.action! }, shapes!, rng, { answers, draws: [] })
  let out = take(req.answers ?? [])
  if ('ask' in out && !req.answers) {
    const ways = waysAlone(rules, alone, item.action, shapes!)
    if (ways.length === 1) out = take(ways[0]!)
  }
  if ('ask' in out) return fail('Pick what it goes to first') as never
  const cards = out.rolls.flatMap(r => (r.sides === undefined ? [] : [{
    who: who.name, what: label, dice: [{ sides: r.sides, faces: [...r.dice] }], added: r.add ? [{ label: '', value: r.add }] : [], total: r.total,
  }]))
  return { live: out.live, what, cards }
}
