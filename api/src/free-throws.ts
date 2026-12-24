// Dice thrown freely at a Game's table (VTTER-266): any mix from the GameSet's tray, for whatever the table wants. A free
// throw applies no rule and changes no value. The dice are rolled here, never sent, and every page plays the same faces
// (decision 2026-12-22, shared dice). Pure, with an injected RNG. Nothing here names any one game.
import shipped from '../../data/gamesets/shipped.json'
import { MAX_PHYSICAL_DICE } from '../../app/src/engine/dicePool.ts'
import type { RollView } from '../../app/src/engine/gameset/fight.ts'
import { cardView, type RollCardView } from '../../app/src/engine/rollCard.ts'
import { DIE_KINDS, type DieKind } from '../../app/src/engine/polyhedra.ts'
import { fail, int, obj } from './sheet.ts'
import type { RollCard } from './table-log.ts'

/** Reads a GameSet's `table` section (data/gamesets/<id>/table.json). Throws on dice the app can't draw. */
export function readTableDice(raw: unknown): DieKind[] {
  if (raw === undefined) return []
  const dice = (raw as { dice?: unknown }).dice
  if (dice === undefined) return []
  if (!Array.isArray(dice) || !dice.length) throw new Error('dice must list at least one kind')
  dice.forEach((kind, i) => {
    if (!DIE_KINDS.includes(kind)) throw new Error(`dice: "${String(kind)}" is not one of ${DIE_KINDS.join(', ')}`)
    if (dice.indexOf(kind) !== i) throw new Error(`dice: "${String(kind)}" is listed twice`)
  })
  return dice as DieKind[]
}

const TRAYS = new Map<string, DieKind[]>()

/** Adds a GameSet's tray, and returns the way to take it out again. Shipped ones are added below; tests add their own. */
export function registerTableDice(id: string, dice: DieKind[]): () => void {
  TRAYS.set(id, dice)
  return () => { TRAYS.delete(id) }
}
for (const [id, set] of Object.entries(shipped.gameSets) as [string, { table?: unknown }][]) registerTableDice(id, readTableDice(set.table))

/** The dice in a GameSet's tray, in the order shown. None means it has no tray. */
export const tableDice = (gameSet: string): readonly DieKind[] => TRAYS.get(gameSet) ?? []

/** Dice picked for a throw, by kind. */
export type Picked = Partial<Record<DieKind, number>>
export type DiceRequest =
  | { do: 'throw'; dice: Picked }
  /** The GM shows the table a throw only they saw. */
  | { do: 'share'; n: number }

/** Reads a request to throw. It says which dice, never what they show. */
export function parseDice(raw: unknown, gameSet: string): DiceRequest {
  const b = obj(raw, 'dice')
  if (b.share !== undefined) return { do: 'share', n: int(b.share, 'dice.share', 0, Number.MAX_SAFE_INTEGER) }
  const kinds = tableDice(gameSet)
  if (!kinds.length) fail('This game has no dice tray')
  const asked = obj(b.throw, 'dice.throw')
  for (const kind of Object.keys(asked)) if (!kinds.includes(kind as DieKind)) fail(`dice.throw can hold ${kinds.join(', ')}`)
  const dice: Picked = {}
  let physical = 0
  for (const kind of kinds) {
    if (asked[kind] === undefined) continue
    const n = int(asked[kind], `dice.throw.${kind}`, 0, MAX_PHYSICAL_DICE)
    if (n) dice[kind] = n
    physical += n * (kind === 'd100' ? 2 : 1)
  }
  if (!physical) fail('Pick some dice to throw')
  if (physical > MAX_PHYSICAL_DICE) fail(`One throw is at most ${MAX_PHYSICAL_DICE} dice`)
  return { do: 'throw', dice }
}

/** How a check's extra die looks: the GameSet's two counts, by which one won. */
export type LookName = 'check-up' | 'check-down'

/** A throw as the live table keeps it: one thrown freely, or a check's roll (VTTER-228). */
export interface FreeThrow {
  /** The change it came with, so each has its own. */
  n: number
  /** A Cognito id: storage only, never sent. */
  by: string
  who: string
  dice: { kind: DieKind; faces: number[]; look?: LookName }[]
  /** What a check's roll was: never what it was for, or against. */
  label?: string
  /** A check's total, which isn't the sum of its dice. */
  total?: number
  /** A check's roll as a card, with how it came out (VTTER-333). */
  card?: RollCard
  /** Thrown by the GM, who alone sees it until they show the table (decision 2026-12-22). */
  secret?: true
}

/** The live table keeps the newest throws only: long enough for every page to have played them. */
export const KEPT_THROWS = 5

export function throwDice(n: number, by: string, who: string, picked: Picked, secret: boolean, rng: () => number): FreeThrow {
  const dice = (Object.entries(picked) as [DieKind, number][])
    .map(([kind, count]) => ({ kind, faces: Array.from({ length: count }, () => Math.floor(rng() * Number(kind.slice(1))) + 1) }))
  return { n, by, who, dice, ...(secret ? { secret: true as const } : {}) }
}

const sum = (faces: number[]) => faces.reduce((a, b) => a + b, 0)

/** The same throw as a card in the log (VTTER-228). */
export const throwCard = (t: FreeThrow): RollCard => ({
  who: t.who, what: '', dice: t.dice.map(d => ({ sides: Number(d.kind.slice(1)), faces: d.faces })), added: [], total: sum(t.dice.flatMap(d => d.faces)),
})

/** A free throw as a member may see it, in the shape a fight's rolls have. */
export interface ThrowView { n: number; mine: boolean; rolls: RollView[]; total: number; label?: string; secret?: true; card?: RollCardView }

/** The throws this member may see, built field by field: never who by, and never one the GM keeps. */
export const throwsView = (throws: FreeThrow[], me: string, gm: boolean): ThrowView[] =>
  throws.filter(t => gm || !t.secret).map(t => ({
    n: t.n, mine: t.by === me, total: t.total ?? sum(t.dice.flatMap(d => d.faces)), ...(t.label === undefined ? {} : { label: t.label }), ...(t.secret ? { secret: true as const } : {}), ...(t.card ? { card: cardView(t.card, gm) } : {}),
    rolls: t.dice.map(d => ({
      n: t.n, who: t.who, label: t.label ?? '', sides: Number(d.kind.slice(1)), dice: d.faces.map(face => ({ face, wave: 0 })), total: sum(d.faces),
      ...(d.look ? { look: d.look } : {}),
    })),
  }))
