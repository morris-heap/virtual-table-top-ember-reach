// The Emberreach slice (VTTER-155): its published GameSet, and the Pocketwarden fight set up on it. Only this folder
// names Emberreach; the engine in engine/gameset/ reads the file and knows no game.

import bestiary from '../../../data/bestiary.json'
import core from '../../../data/core.json'
import version from '../../../data/gamesets/emberreach/versions/0.33.0.json'
import pregens from '../../../data/pregens.json'
import { act, newBattle, setValue, type Placement } from '../engine/gameset/battle.ts'
import { startCards } from '../engine/gameset/cards.ts'
import { loadGameSet } from '../engine/gameset/load.ts'
import { openSpace } from '../engine/gameset/space.ts'
import type { BattleState, Outcome, Rng } from '../engine/gameset/types.ts'

export const emberreach = loadGameSet(version)

/** Zones are narrated (core rules §6.3), so no rule here reads the map. */
export const space = openSpace

export const SIDES = ['characters', 'foes']

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
/** The pre-made heroes of the playtest packet, by their row in the GameSet. */
export const PREGENS = pregens.heroes.map((h) => ({ id: slug(h.name), name: h.name, calling: h.calling }))

const foeName = (id: string) => bestiary.enemies.find((e) => e.id === id)?.name ?? id
export const NAMES: Record<string, string> = {
  ...Object.fromEntries(PREGENS.map((p) => [p.id, p.name])),
  grubbin: 'Grubbin ally',
  pocketwarden: foeName('pocketwarden'),
  mistmimic: foeName('mistmimic'),
}

export interface Setup {
  heroes: string[]
  gmStyle: 'storyteller' | 'dice'
  grubbin: boolean
  mistmimic: boolean
}

const settled = (out: Outcome): BattleState => {
  if (out.pending) throw new Error('Setting up a fight asks nobody anything')
  return out.state
}

/** The boss fight of *The Pocketwarden*: hands dealt and still to draw, Dread at one a player, chips drawn. */
export function newFight(setup: Setup, rng: Rng): BattleState {
  const place = (id: string, table: string, row: string, side: string, at: number): Placement => ({ id, table, row, side, at, facing: 0 })
  const count = setup.heroes.length
  const placements = [
    ...setup.heroes.map((id, at) => place(id, 'hero', id, SIDES[0]!, at)),
    ...(setup.grubbin && count ? [place('grubbin', 'hero', 'grubbin-ally', SIDES[0]!, count)] : []),
    place('pocketwarden', 'foe', 'pocketwarden', SIDES[1]!, count + 1),
    ...(setup.mistmimic ? [place('mistmimic', 'foe', 'mistmimic', SIDES[1]!, count + 2)] : []),
  ]
  let state = newBattle(emberreach, placements, SIDES)
  if (state.entities.some((e) => e.id === 'grubbin')) {
    state = settled(setValue(emberreach, state, space, 'grubbin', 'leader', setup.heroes[0]!, rng))
  }
  state = settled(setValue(emberreach, state, space, null, 'gmStyle', setup.gmStyle, rng))
  state = settled(setValue(emberreach, state, space, null, 'dread', count * core.dread.startPerPlayer, rng))
  for (const hero of setup.heroes) state = settled(act(emberreach, state, space, { entity: hero, action: 'session-draw' }, rng))
  return startCards(emberreach, state, space, rng)
}
