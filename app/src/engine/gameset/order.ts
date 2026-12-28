// Who goes when for the rest of the round (VTTER-262), for any turn order the engine runs, so one turn bar draws them all.
// Pure, and nothing here names any one game.
import { cardOrder, dealIn } from './cards.ts'
import type { Engine } from './load.ts'
import type { BattleState, Space, Turn, TurnOrder } from './types.ts'

/** The turns left in the round as `viewer` (a Side's name, or `all`) may see them, the one under way first. */
export function turnOrder(engine: Engine, state: BattleState, space: Space, viewer: string): TurnOrder {
  const order = engine.cards ? cardOrder(engine, state, space, viewer) : { turns: alternating(state), toDraw: [] }
  const joining = state.over ? [] : (state.turn.joined ?? []).filter((id) => state.entities.some((e) => e.id === id && e.inPlay))
  return joining.length ? { ...order, joining } : order
}

/**
 * Gives those just added to a battle under way their place in its turn order (VTTER-353): a turn in this round (`now`), or none
 * until the next one begins. Whoever is acting goes on as they were.
 */
export function takePlaces(engine: Engine, state: BattleState, space: Space, ids: string[], now: boolean): BattleState {
  if (engine.cards) return dealIn(engine, state, space, ids, now)
  if (now) return state
  // Counted as having acted, so no Side waits for them.
  const { turn } = state
  return { ...state, turn: { ...turn, acted: [...turn.acted, ...ids], joined: [...turn.joined ?? [], ...ids] } }
}

/**
 * Sides taking turns, each with one of its Entities still to act: it picks which as its turn comes, so a turn lists all it may
 * pick from. A Side that passes changes what follows.
 */
function alternating(state: BattleState): Turn[] {
  const { sides, side, active, acted } = state.turn
  if (state.over || !side) return []
  const left = new Map(sides.map((s) => [s, state.entities
    .filter((e) => e.inPlay && e.values.side === s && e.id !== active && !acted.includes(e.id)).map((e) => e.id)]))
  const count = new Map([...left].map(([s, ids]) => [s, ids.length]))
  const turns: Turn[] = active ? [{ who: [active], due: [active], playing: true }] : []
  let at = sides.indexOf(side) + (active ? 1 : 0)
  for (let skipped = 0; skipped < sides.length; at++) {
    const next = sides[at % sides.length]!
    const n = count.get(next)!
    if (!n) { skipped++; continue }
    skipped = 0
    count.set(next, n - 1)
    const who = left.get(next)!
    turns.push({ who, due: who, ...(who.length > 1 ? { oneOf: true } : {}) })
  }
  return turns
}
