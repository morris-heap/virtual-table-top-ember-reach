// A check called for at the table (VTTER-228), for both sides: the API rolls it and the page shows what is about to be
// rolled. What weighs on it is the GameSet's. Pure, and it names no game.
import type { LiveValue } from '../../../api/src/live-props.ts'
import { priceOf, spendPays } from '../../../api/src/tokens.ts'
import { netModifierDie } from './dice.ts'
import type { RollerDef, TableCheckDef } from './roller.ts'

/** What to roll, as a player reads it: "Insight (Wits + Insight)", or the Attribute alone. */
export const rollName = (attribute: string, skill: string | null) => (skill ? `${skill} (${attribute} + ${skill})` : attribute)

/** The sheet's own roll of this name, such as one with a number of its own (VTTER-347): it takes no Attribute and no skill. */
export const rollNamed = (table: TableCheckDef, name: string) => table.rolls.find(r => r.name === name)

/** What a character's own state takes off a roll with this Attribute, by live property id. One of the sheet's own rolls weighs as its Attribute does. */
export function weighsOn(table: TableCheckDef, values: Record<string, LiveValue>, rolled: string): { live: string; count: number }[] {
  const other = rollNamed(table, rolled)
  const attribute = other ? other.attribute : rolled
  if (attribute === undefined) return []
  return table.downs.flatMap(d => {
    const v = values[d.live]
    const count = d.attribute === undefined ? (Array.isArray(v) ? v.filter(x => x.toLowerCase() === attribute.toLowerCase()).length : 0)
      : d.attribute === attribute && typeof v === 'number' ? v : 0
    return count ? [{ live: d.live, count }] : []
  })
}

/** What a player may put on a roll before it is made: a token bet, or something bought with tokens. */
export type Stake = { bet: string } | { spend: string }

/** What a character holding these tokens may stake, in the rules' own words. */
export function stakesFor(roller: RollerDef, held: Record<string, number>): { id: string; stake: Stake; label: string; ups: number }[] {
  const { tokens, bets, table } = roller
  if (!tokens) return []
  const colours = [...tokens.prop.colours, ...(tokens.prop.apart ? [tokens.prop.apart] : [])]
  return [
    ...colours.filter(c => bets?.colours[c.id] && tokens.bet.colours[c.id] && (held[c.id] ?? 0) > 0).map(c => ({
      id: `bet:${c.id}`, stake: { bet: c.id },
      label: `${tokens.bet.label} ${c.label.toLowerCase()}. ${tokens.bet.colours[c.id].text}`, ups: bets!.colours[c.id].extraUp ?? 0,
    })),
    ...(table?.spend ?? []).flatMap(s => {
      const item = tokens.spend.items.find(i => i.id === s.id)
      return item && spendPays(tokens.prop, held, item) ? [{ id: `spend:${s.id}`, stake: { spend: s.id }, label: `${tokens.spend.label} ${priceOf(tokens, item).toLowerCase()}. ${item.effect}`, ups: s.ups }] : []
    }),
  ]
}

/** The dice a roll with these counts throws, to lie in a hand. */
export function checkDice(roller: RollerDef, ups: number, downs: number): { sides: number; count: number; look?: string }[] {
  const die = netModifierDie(roller.check, ups, downs)
  return [{ sides: roller.check.die, count: 1 }, ...(die ? [{ sides: Math.abs(die), count: 1, look: die > 0 ? 'check-up' : 'check-down' }] : [])]
}

/** How a check's extra die is drawn on the stage, by the key the API gives it. */
export function checkLooks(roller: RollerDef | undefined): Record<string, { name: string; body: string; number: string }> {
  const m = roller?.check.modifier
  return { ...(m?.up.look ? { 'check-up': m.up.look } : {}), ...(m?.down.look ? { 'check-down': m.down.look } : {}) }
}
