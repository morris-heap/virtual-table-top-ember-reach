// Rolling a GameSet's check (VTTER-251): one die plus what the player sets, against a target. The die, the modifier
// dice, the degrees of result and the shared pool are the GameSet's own (data/gamesets/<id>/roller.json, read by
// roller.ts), so this file names none of them. Pure.
import type { CheckDef, DegreeDef, PoolDef } from './roller.ts'

export type Rng = () => number

export interface CheckInput {
  /** A value for each of the check's inputs, by id. */
  values: Record<string, number>
  target: number
  ups: number
  downs: number
}

export interface CheckResult {
  natural: number
  /** The value each input had, in the check's order. */
  added: number[]
  /** Net modifier die, added (1) or taken away (-1). Null when there is none. */
  modDie: { sides: number; roll: number; sign: 1 | -1 } | null
  total: number
  target: number
  margin: number
  degree: DegreeDef
}

/** Roll one die with `sides` faces using an injectable RNG returning [0, 1). */
export function roll(sides: number, rng: Rng = Math.random): number {
  return Math.floor(rng() * sides) + 1
}

/**
 * Ups and downs cancel one for one; the net count picks the die, and the last die is the most it gets.
 * Returns the die's signed size, or 0 for none.
 */
export function netModifierDie(check: CheckDef, ups: number, downs: number): number {
  const dice = check.modifier?.dice ?? []
  const net = ups - downs
  if (net === 0 || dice.length === 0) return 0
  return Math.sign(net) * dice[Math.min(Math.abs(net), dice.length) - 1]
}

/** The first of the check's degrees that fits. The reader makes sure the last one fits everything. */
export function degreeOf(check: CheckDef, natural: number, total: number, target: number): DegreeDef {
  const margin = total - target
  return check.degrees.find(d =>
    (d.natural === undefined || natural === d.natural) &&
    (d.beatBy === undefined || margin >= d.beatBy) &&
    (d.missBy === undefined || margin >= -d.missBy))!
}

/** Scores a roll already made, such as the landing page's example. */
export function scoreCheck(
  check: CheckDef, natural: number, modDie: CheckResult['modDie'], input: Pick<CheckInput, 'values' | 'target'>,
): CheckResult {
  const { target } = input
  const added = check.inputs.map(i => input.values[i.id] ?? 0)
  const total = added.reduce((sum, n) => sum + n, natural) + (modDie ? modDie.sign * modDie.roll : 0)
  return { natural, added, modDie, total, target, margin: total - target, degree: degreeOf(check, natural, total, target) }
}

export function rollCheck(check: CheckDef, input: CheckInput, rng: Rng = Math.random): CheckResult {
  const natural = roll(check.die, rng)
  const signed = netModifierDie(check, input.ups, input.downs)
  const sides = Math.abs(signed)
  const modDie = signed === 0 ? null : { sides, roll: roll(sides, rng), sign: (signed > 0 ? 1 : -1) as 1 | -1 }
  return scoreCheck(check, natural, modDie, input)
}

/** The pool after adding (or spending) some: never below 0 or past its maximum. */
export const changePool = (pool: PoolDef, held: number, by: number) => Math.min(pool.max, Math.max(0, held + by))

/** The pool after a scene ends. */
export const endScene = (pool: PoolDef, held: number) => (pool.emptiesAtSceneEnd ? 0 : held)
