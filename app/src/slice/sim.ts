// The simulations behind rules/fissionbreak.md §10, run through the table engine (VTTER-133). The policy is §10's: one
// die always goes to Drive, every Frame is in range (the open space: no map, so no movement, facing, cover or Meltdown
// blast), and a Frame overpulls when it is safe. What §10 doesn't say (which weapon, which target, what to do with
// the rest) is written here: the best expected damage at the enemy with the least Hull, Lock with a spare die, then Vent.

import { act, beginTurn, endTurn, newBattle, offers, ready, startBattle, type Offer } from '../engine/gameset/battle.ts'
import type { Engine } from '../engine/gameset/load.ts'
import { openSpace } from '../engine/gameset/space.ts'
import type { BattleState, Entity, Rng } from '../engine/gameset/types.ts'
import { fissionbreak } from './fissionbreak.ts'

const engine: Engine = fissionbreak
const space = openSpace

type Rows = Record<string, Record<string, number | string | boolean | string[] | undefined>>
const frames = engine.tables.frame!.rows as Rows
const weapons = engine.tables.weapon!.rows as Rows
const constant = (name: string) => Number((engine.def.properties as Record<string, { default: number }>)[name]!.default)

/** A Frame's number: its value in play, or its row's. */
const stat = (e: Entity, name: string) => Number(e.values[name] ?? frames[e.row]![name] ?? 0)
const pool = (e: Entity) => (e.values.dice as number[] | undefined) ?? []

/**
 * How many Rods over its own a Frame pulls: `overpull` when it is safe. `expected`: its expected Flux stays within
 * Containment. `before-splits`: the overpull alone keeps it within Containment.
 */
export function rodsFor(e: Entity, overpull: number, safety: Policy['safety'] = 'expected'): number {
  const rods = stat(e, 'rods')
  for (let k = overpull; k > 0; k--) {
    // Each die splits 1 time in 5 (a 6, and its own splits), so it gives 0.2 Flux on average (§10).
    const splits = safety === 'expected' ? (rods + k) * 0.2 : 0
    if (stat(e, 'flux') + k + splits <= stat(e, 'containment')) return rods + k
  }
  return rods
}

function expectedDamage(weapon: string, target: Entity): number {
  const w = weapons[weapon]!
  const hit = Math.min(10, Math.max(0, 11 - (stat(target, 'guard') - Number(w.aim))))
  return (hit / 10) * Math.max(1, Number(w.damage) - stat(target, 'armor'))
}

export interface Counter { actions: number }

/** The choices §10 leaves open. */
export interface Policy {
  /** Spend a spare die on Lock before an attack. */
  lock: boolean
  /** Spend leftover dice on Vent (while there is Flux) and then Brace. */
  vent: boolean
  brace: boolean
  /** Attack the enemy with the least Hull, or the first one in the roster. */
  target: 'weakest' | 'first'
  /** When an overpull is safe (rodsFor). */
  safety: 'expected' | 'before-splits'
}
export const POLICY: Policy = { lock: true, vent: true, brace: true, target: 'weakest', safety: 'expected' }

/** Spends one activation's dice by the policy above. */
function spend(state: BattleState, id: string, rng: Rng, counter: Counter, policy: Policy): BattleState {
  let s = state
  const take = (offer: Offer, die: number, target?: string) => {
    counter.actions++
    s = act(engine, s, space, { entity: id, action: offer.action, row: offer.row, target, die }, rng).state
    s.log = []
  }
  const smallest = (offer: Offer) => offer.dice!.reduce((best, i) => (pool(self())[i]! < pool(self())[best]! ? i : best))
  const self = () => s.entities.find((e) => e.id === id)!
  const now = () => offers(engine, s, space, id)

  const drive = now().find((o) => o.action === 'drive')
  if (drive) take(drive, smallest(drive))
  for (let guard = 0; guard < 20 && self().inPlay && !s.over; guard++) {
    const available = now()
    const fires = available.filter((o) => o.action === 'fire')
    if (fires.length) {
      const enemies = (targets: string[]) => targets.map((t) => s.entities.find((e) => e.id === t)!)
      const candidates = enemies(fires[0]!.targets!)
      const target = policy.target === 'first' ? candidates[0]! : candidates.sort((a, b) => stat(a, 'hull') - stat(b, 'hull'))[0]!
      const best = fires.filter((o) => o.targets!.includes(target.id))
        .sort((a, b) => expectedDamage(b.row!, target) - expectedDamage(a.row!, target))[0]!
      const payWith = smallest(best)
      const lock = available.find((o) => o.action === 'lock')
      const spare = lock?.dice!.filter((i) => i !== payWith)
      if (policy.lock && lock && spare!.length && pool(self()).length > 2) {
        take(lock, spare!.reduce((a, i) => (pool(self())[i]! < pool(self())[a]! ? i : a)))
        continue
      }
      take(best, payWith, target.id)
      continue
    }
    const vent = available.find((o) => o.action === 'vent')
    if (policy.vent && vent && stat(self(), 'flux') > 0) {
      take(vent, smallest(vent))
      continue
    }
    const brace = available.find((o) => o.action === 'brace')
    if (policy.brace && brace) {
      take(brace, smallest(brace))
      continue
    }
    break
  }
  return s
}

export interface BattleResult { winner: string | null; rounds: number }

/** One battle to the end: Sides alternate activating their Frames, in roster order. */
export function battle(rosters: [string[], string[]], overpull: [number, number], rng: Rng, counter: Counter = { actions: 0 },
  policy: Policy = POLICY): BattleResult {
  const sides = ['first', 'second']
  let at = 0
  const placements = rosters.flatMap((roster, side) => roster.map((row, k) =>
    ({ id: `${sides[side]}-${k}`, table: 'frame', row, side: sides[side]!, at: at++, facing: 0 })))
  let s = startBattle(engine, newBattle(engine, placements, sides), space, rng)
  s.log = []
  while (!s.over && s.turn.round <= 100) {
    const next = ready(s)[0]
    if (!next) throw new Error('Nobody can act')
    const side = sides.indexOf(String(next.values.side))
    counter.actions++
    s = beginTurn(engine, s, space, next.id, rng, [rodsFor(next, overpull[side]!, policy.safety)]).state
    s.log = []
    if (!s.over) s = spend(s, next.id, rng, counter, policy)
    if (!s.over) {
      counter.actions++
      s = endTurn(engine, s, space, rng)
      s.log = []
    }
  }
  return { winner: s.over?.winner ?? null, rounds: s.turn.round }
}

/** The share of battles the first Side wins, and the average rounds. */
export function battles(n: number, rosters: [string[], string[]], overpull: [number, number], rng: Rng, counter?: Counter,
  policy: Policy = POLICY) {
  let wins = 0
  let rounds = 0
  for (let i = 0; i < n; i++) {
    const result = battle(rosters, overpull, rng, counter, policy)
    if (result.winner === 'first') wins++
    rounds += result.rounds
  }
  return { wins: wins / n, rounds: rounds / n }
}

/** One activation from a starting Flux, pulling `extra` Rods over: whether it made a Break check, and how many dice it rolled. */
export function activation(row: string, flux: number, extra: number, rng: Rng): { breakCheck: boolean; dice: number } {
  const placements = [
    { id: 'a', table: 'frame', row, side: 'first', at: 0, facing: 0 },
    { id: 'b', table: 'frame', row, side: 'second', at: 1, facing: 0 },
  ]
  let s = newBattle(engine, placements, ['first', 'second'])
  s = { ...s, entities: s.entities.map((e) => (e.id === 'a' ? { ...e, values: { ...e.values, flux: 0 } } : e)) }
  s = startBattle(engine, s, space, rng)
  // Whoever goes first, it's Frame a's activation we measure.
  s = { ...s, turn: { ...s.turn, side: 'first' }, entities: s.entities.map((e) => (e.id === 'a' ? { ...e, values: { ...e.values, flux } } : e)), log: [] }
  const out = beginTurn(engine, s, space, 'a', rng, [Number(frames[row]!.rods) + extra]).state
  const pull = out.log.find((l) => l.kind === 'roll' && l.check !== undefined)
  return { breakCheck: out.log.some((l) => l.kind === 'pick'), dice: pull?.kind === 'roll' ? pull.dice.length : 0 }
}

export const ROWS = Object.keys(frames)
export const OVERPULL_MAX = constant('overpullMax')

/** A seeded RNG (mulberry32), so a simulation can be repeated exactly. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
