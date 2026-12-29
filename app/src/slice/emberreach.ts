// The Emberreach slice (VTTER-155): its published GameSet, and the Pocketwarden fight set up on it. Only this folder
// names Emberreach; the engine in engine/gameset/ reads the file and knows no game.

import bestiary from '../../../data/bestiary.json'
import { potDraws } from '../../../api/src/tokens.ts'
import fights from '../../../data/gamesets/fights.json'
import tokens from '../../../data/gamesets/emberreach/tokens.json'
import { act, newBattle, setValue, type Placement } from '../engine/gameset/battle.ts'
import { startCards } from '../engine/gameset/cards.ts'
import { loadGameSet } from '../engine/gameset/load.ts'
import { openSpace } from '../engine/gameset/space.ts'
import type { BattleState, Outcome, Rng } from '../engine/gameset/types.ts'

/** Its newest version, as the live table runs it. */
const { combat, version } = fights.gameSets.emberreach
export const emberreach = loadGameSet(version)

/** Zones are narrated (core rules §6.3), so no rule here reads the map. */
export const space = openSpace

export const SIDES = ['characters', 'foes']

const rows = emberreach.tables.character!.rows as Record<string, { title?: string; calling?: string }>
/** The pre-made characters of the playtest packet: the rows of the GameSet that carry a name. */
export const PREGENS = Object.entries(rows).flatMap(([id, row]) => (row.title ? [{ id, name: row.title, calling: row.calling! }] : []))

const foeName = (id: string) => bestiary.enemies.find((e) => e.id === id)?.name ?? id
export const NAMES: Record<string, string> = {
  ...Object.fromEntries(PREGENS.map((p) => [p.id, p.name])),
  grubbin: 'Grubbin ally',
  pocketwarden: foeName('pocketwarden'),
  mistmimic: foeName('mistmimic'),
}

export interface Setup {
  characters: string[]
  gmStyle: 'storyteller' | 'dice'
  grubbin: boolean
  mistmimic: boolean
}

const settled = (out: Outcome): BattleState => {
  if (out.pending) throw new Error('Setting up a fight asks nobody anything')
  return out.state
}

/** The game Properties that hold each colour of chip: in the bag, and with the GM. */
export const CHIPS = Object.keys(combat.pot).map((colour) => ({
  colour, bag: combat.bag[colour as keyof typeof combat.bag], pot: combat.pot[colour as keyof typeof combat.pot],
}))
/** A game value, or its default before anything has set it. */
export const gameNumber = (state: BattleState, name: string) =>
  Number(state.game[name] ?? (emberreach.def.properties as Record<string, { default?: number }>)[name]?.default ?? 0)

/** One chip drawn at random from the bag for the GM. */
function drawForGm(state: BattleState, rng: Rng): BattleState {
  const left = CHIPS.map((c) => gameNumber(state, c.bag))
  let at = Math.floor(rng() * left.reduce((a, b) => a + b, 0))
  const { bag, pot } = CHIPS[left.findIndex((n) => (at -= n) < 0)]!
  const less = settled(setValue(emberreach, state, space, null, bag, gameNumber(state, bag) - 1, rng))
  return settled(setValue(emberreach, less, space, null, pot, gameNumber(less, pot) + 1, rng))
}

/** The boss fight of *The Pocketwarden*: hands dealt and still to draw, the GM's chips and everyone's drawn. */
export function newFight(setup: Setup, rng: Rng): BattleState {
  const place = (id: string, table: string, row: string, side: string, at: number): Placement => ({ id, table, row, side, at, facing: 0 })
  const count = setup.characters.length
  const placements = [
    ...setup.characters.map((id, at) => place(id, 'character', id, SIDES[0]!, at)),
    ...(setup.grubbin && count ? [place('grubbin', 'character', 'grubbin-ally', SIDES[0]!, count)] : []),
    place('pocketwarden', 'foe', 'pocketwarden', SIDES[1]!, count + 1),
    ...(setup.mistmimic ? [place('mistmimic', 'foe', 'mistmimic', SIDES[1]!, count + 2)] : []),
  ]
  let state = newBattle(emberreach, placements, SIDES)
  if (state.entities.some((e) => e.id === 'grubbin')) {
    state = settled(setValue(emberreach, state, space, 'grubbin', 'leader', setup.characters[0]!, rng))
  }
  state = settled(setValue(emberreach, state, space, null, 'gmStyle', setup.gmStyle, rng))
  // The GM draws first, from the same bag (core rules §6.8).
  for (let n = potDraws(tokens.potRules.draw, count); n > 0; n--) state = drawForGm(state, rng)
  for (const id of setup.characters) state = settled(act(emberreach, state, space, { entity: id, action: 'session-draw' }, rng))
  return startCards(emberreach, state, space, rng)
}
