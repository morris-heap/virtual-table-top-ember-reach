// Loading a GameSet version for the table engine (VTTER-133). The file is checked with the importer's own checker,
// imported rather than ported, so the app refuses exactly what CI refuses. Then anything the engine doesn't run yet is
// refused by name, so a GameSet never half-works.

import type { CardsConfig } from '../../../../tools/importer/src/gameset/cards.ts'
import materialData from '../../../../data/materials.json'
import { checkDefinition, type PropertyDecl, type TableDef } from '../../../../tools/importer/src/gameset/schema.ts'
import { type Formula, parseFormula } from '../../../../tools/importer/src/rules/formula.ts'
import type { GameSetDefinition } from './types.ts'

export type Step = Record<string, unknown> & { do: string }
export interface Handler { on: string; when?: string; apply: string | Step[] }
export interface Modifier { on: string; op: string; value: unknown; when?: string; once?: boolean }
/** While a condition with one holds, rules can't make a value `less` (or `more`): a number, or how many rows a list has (VTTER-359). */
export interface Bar { property: string; against: 'less' | 'more'; note?: string }
export interface ConditionDef { modifiers?: Modifier[]; handlers?: Handler[]; bars?: Bar[] }
export interface DiceCheck {
  type?: string; dice: string; add?: string | number; against?: string | number; again?: number; keep?: string; traits?: string[]
}
export interface ActionDef {
  cost?: { pay?: Record<string, { atLeast?: unknown } | unknown>; slots?: unknown }
  effect?: string; steps?: Step[]; builtIn?: string
  when?: string
  limit?: { count: unknown; per: string }
  traits?: string[]
  each?: { in: string; as: string }
  /** Aimed at any number of targets: the effect runs once for each, its cost paid once. */
  many?: { before?: string; then?: string }
  timing?: string
  /** Whoever takes it may be its target too (VTTER-359). */
  self?: boolean
  /** What gives it: `basic`, or the kind and name of what does. */
  grantedBy?: unknown
}

export interface Engine {
  def: GameSetDefinition
  /** Entity tables by name. */
  tables: Record<string, TableDef>
  effects: Record<string, Step[]>
  conditions: Record<string, ConditionDef>
  handlers: Handler[]
  modifiers: Modifier[]
  checks: Record<string, DiceCheck>
  actions: Record<string, ActionDef>
  /** The pool Property a turn spends, and the event that empties it. */
  pool?: { property: string; clears: string }
  firstSide?: { lowest: string }
  /** The deck and hands of the `card-hands` turn order. */
  cards?: CardsConfig
  /** Parsed formulas, read once (ADR 0014, point 11). */
  formula(source: string): Formula
}

/** Every key the engine runs. A GameSet using anything else is refused at load with "not supported yet". */
const UNSUPPORTED: { at: string; test: (def: GameSetDefinition) => boolean }[] = [
  { at: 'features', test: (def) => def.features !== undefined },
  { at: 'groups', test: (def) => def.groups !== undefined },
  { at: 'turnOrder other than alternate-entities or card-hands', test: (def) => !['alternate-entities', 'card-hands'].includes(def.turnOrder) },
  { at: 'action slots', test: (def) => JSON.stringify(def.actions ?? {}).includes('"slots"') },
  { at: 'areas', test: (def) => JSON.stringify(def).includes('"area"') },
  { at: 'group targets', test: (def) => JSON.stringify(def).includes('"group:') },
  { at: 'action instances', test: (def) => JSON.stringify(def.actions ?? {}).includes('"instance"') },
  { at: 'rolled: handlers', test: (def) => JSON.stringify(def.handlers ?? []).includes('"rolled:') },
  { at: 'timed conditions (for)', test: (def) => JSON.stringify(def).includes('"for":') },
  { at: 'pick from a table', test: (def) => /"do":"pick"[^}]*"table"/.test(JSON.stringify(def)) },
  { at: 'built-in actions', test: (def) => JSON.stringify(def.actions ?? {}).includes('"builtIn"') },
]

export class GameSetError extends Error {
  override name = 'GameSetError'
}

export function loadGameSet(file: unknown): Engine {
  const materials = materialData.materials.map((m: { id: string }) => m.id)
  const { problems } = checkDefinition(file, { materials })
  if (problems.length) throw new GameSetError(`The GameSet doesn't pass its check:\n${problems.join('\n')}`)
  const def = file as GameSetDefinition
  const missing = UNSUPPORTED.filter((u) => u.test(def)).map((u) => u.at)
  if (missing.length) throw new GameSetError(`Not supported yet: ${missing.join(', ')}`)

  const cache = new Map<string, Formula>()
  const economy = (def.actionEconomy ?? {}) as { pool?: Engine['pool']; firstSide?: Engine['firstSide']; cards?: CardsConfig }
  return {
    def,
    tables: (def.tables ?? {}) as Record<string, TableDef>,
    effects: (def.effects ?? {}) as Record<string, Step[]>,
    conditions: (def.conditions ?? {}) as Record<string, ConditionDef>,
    handlers: (def.handlers ?? []) as Handler[],
    modifiers: (def.modifiers ?? []) as Modifier[],
    checks: (def.diceChecks ?? {}) as Record<string, DiceCheck>,
    actions: (def.actions ?? {}) as Record<string, ActionDef>,
    pool: economy.pool,
    firstSide: economy.firstSide,
    cards: def.turnOrder === 'card-hands' ? economy.cards : undefined,
    formula(source) {
      let parsed = cache.get(source)
      if (!parsed) cache.set(source, (parsed = parseFormula(source)))
      return parsed
    },
  }
}

/** A Property's declaration in an Entity table, if it has one. */
export function declOf(engine: Engine, table: string, name: string): PropertyDecl | undefined {
  return engine.tables[table]?.properties?.[name]
}

/** A game-level Property's declaration. */
export function gameDecl(engine: Engine, name: string): PropertyDecl | undefined {
  return (engine.def.properties as Record<string, PropertyDecl> | undefined)?.[name]
}

/** One row of a table, as stored in the GameSet. */
export function rowOf(engine: Engine, table: string, id: string): Record<string, unknown> | undefined {
  return engine.tables[table]?.rows?.[id] as Record<string, unknown> | undefined
}
