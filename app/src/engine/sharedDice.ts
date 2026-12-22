// The dice of a Game's rolls on every member's stage (VTTER-234), pure. A roll's result is fixed where it is rolled (the
// API today) and comes in the member's own view; this says which rolls are new to a page, which dice are drawn for them,
// and how a die is turned so that it lands on the face it was given.
import { type DieRole, MAX_PHYSICAL_DICE } from './dicePool'
import type { Quat } from './diceReading'
import type { RollView } from './gameset/fight'
import { DIE_KINDS, faceFrame, type DieKind, type Solid, type SolidKind, solidKindOf, type Vec3 } from './polyhedra'

// ---------------------------------------------------------------- which rolls are new

/** The rolls a page has dealt with, or null before its first look at the table. */
export interface Seen { rolls: ReadonlySet<number>; last: number }

/**
 * The rolls to show now. What was there at the first look is old. A fight that ended or started again counts its log from
 * nothing, so its rolls are new even where the last one had the same numbers. `log` is the newest line of the fight's log.
 */
export function freshRolls(seen: Seen | null, fight: { rolls: readonly RollView[]; log: number } | null): { seen: Seen; fresh: RollView[] } {
  if (!fight) return { seen: { rolls: new Set(), last: -1 }, fresh: [] }
  const known = seen && fight.log >= seen.last ? seen.rolls : new Set<number>()
  return {
    seen: { rolls: new Set([...known, ...fight.rolls.map(r => r.n)]), last: fight.log },
    fresh: seen ? fight.rolls.filter(r => !known.has(r.n)) : [],
  }
}

// ---------------------------------------------------------------- which dice are drawn

/** One die on the stage, and the raw number of the face it lands on. */
export interface StageDie {
  id: string
  kind: DieKind
  solid: SolidKind
  role: DieRole
  face: number
  /** 0 is thrown first. A die rolled again is thrown once those before it have landed. */
  wave: number
  /** The GameSet's look for it, if the rules give one. */
  look?: string
}

export const kindOf = (sides: number): DieKind | undefined => DIE_KINDS.find(k => k === `d${sides}`)

/** The dice to throw for these rolls: at most the tray's limit. The rest, and dice of no solid we have, are only numbers. */
export function stageDice(rolls: readonly RollView[]): StageDie[] {
  const out: StageDie[] = []
  for (const r of rolls) {
    const kind = kindOf(r.sides)
    if (!kind) continue
    r.dice.forEach(({ face, wave }, i) => {
      const id = `${r.n}-${i}`
      const base = { kind, solid: solidKindOf(kind), wave, ...(r.look !== undefined ? { look: r.look } : {}) }
      const made: StageDie[] = kind === 'd100'
        // 100 is 00 and 0.
        ? [{ ...base, id: `${id}-tens`, role: 'tens', face: Math.floor(face / 10) % 10 }, { ...base, id: `${id}-units`, role: 'units', face: face % 10 }]
        // A d10 is marked 0 to 9.
        : [{ ...base, id, role: 'single', face: kind === 'd10' ? face % 10 : face }]
      if (out.length + made.length <= MAX_PHYSICAL_DICE) out.push(...made)
    })
  }
  return out
}

/** The dice in someone's hand, to be drawn before anyone knows what they will show. */
export const heldDice = (dice: readonly { sides: number; count: number; look?: string }[]): StageDie[] =>
  stageDice(dice.map(({ sides, count, look }, n) => ({
    n, who: '', label: '', sides, dice: Array.from({ length: count }, () => ({ face: 1, wave: 0 })), total: 0, ...(look !== undefined ? { look } : {}),
  })))

/**
 * Which die of the result each die thrown by hand is (none if the result has no such die), and the dice that weren't in the
 * hand, such as one rolled again, which are thrown after.
 */
export function matchHeld(held: readonly StageDie[], result: readonly StageDie[]): { wanted: (StageDie | undefined)[]; extra: StageDie[] } {
  const left = [...result]
  const wanted = held.map(h => {
    const i = left.findIndex(d => d.wave === 0 && d.kind === h.kind && d.role === h.role && d.look === h.look)
    return i < 0 ? undefined : left.splice(i, 1)[0]
  })
  return { wanted, extra: left }
}

// ---------------------------------------------------------------- landing on a given face

/** The rotation with these images of the x, y and z axes. */
function quatOf(x: Vec3, y: Vec3, z: Vec3): Quat {
  const trace = x[0] + y[1] + z[2]
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1)
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2])
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2])
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1])
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]
}

/**
 * The turn that puts the face numbered `wanted` where the one numbered `landed` is, and the solid onto itself. A die drawn
 * turned by this from the start moves just as the physics moved it, and shows `wanted` where it would have shown `landed`.
 */
export function faceTurn(solid: Solid, landed: number, wanted: number): Quat {
  // Each face's own axes. Lining up the corner its number points at, too, makes the turn a symmetry of the solid.
  const axes = (value: number): Vec3[] => {
    const i = solid.faces.findIndex(f => f.value === value)
    if (i < 0) throw new Error(`A ${solid.kind} has no face ${value}`)
    const { right, up } = faceFrame(solid, i)
    return [right, up, solid.faces[i].normal]
  }
  const from = axes(wanted)
  const to = axes(landed)
  const image = (axis: number): Vec3 => {
    const at = (row: number) => to.reduce((sum, t, k) => sum + t[row] * from[k][axis], 0)
    return [at(0), at(1), at(2)]
  }
  return quatOf(image(0), image(1), image(2))
}
