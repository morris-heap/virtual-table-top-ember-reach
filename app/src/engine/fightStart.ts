// Starting a fight from what stands on the stage map (VTTER-306): which enemies are in it at first, and how many more the
// scene brings that aren't on the map. Pure. The API says what stands there and who each is; every word is the GameSet's.
import type { FightBody, FightSetup } from '../api/types.ts'

type Start = Extract<FightBody, { do: 'start' }>
export type OnMap = NonNullable<FightSetup['tokens']>[number]

/** The enemies on the map the GM would mean: all but one that is out already, GM-only on the map, or on the characters' side. */
export const tickedAtFirst = (t: OnMap) => t.skip === undefined

/** How many of each foe the scene brings besides those on the map, ticked or not, so nobody is counted twice. */
export const besidesMap = (setup: Pick<FightSetup, 'scene' | 'tokens'>): FightSetup['scene'] =>
  setup.scene.map(f => ({ id: f.id, count: Math.max(0, f.count - (setup.tokens ?? []).filter(t => t.entry === f.id).length) })).filter(f => f.count > 0)

/** The request that starts it. With no map up it names no tokens, and the API joins them if one goes up later. */
export function startOf(setup: FightSetup, foes: Start['foes'], ticked: (t: OnMap) => boolean, chosen: Record<string, string>): Start {
  return { do: 'start', foes, ...(setup.tokens?.length ? { tokens: setup.tokens.filter(ticked).map(t => t.id) } : {}), setup: chosen }
}

/** The first option of each setup choice. */
export const firstChoices = (setup: Pick<FightSetup, 'setup'>) => Object.fromEntries(setup.setup.map(s => [s.game, s.options[0]?.id ?? '']))
