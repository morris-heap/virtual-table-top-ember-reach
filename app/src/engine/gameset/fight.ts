// A fight at a Game's live table (VTTER-36, ADR 0020): the table engine run for every member, with the GameSet's
// combat.json saying how a Game's characters and an adventure's foes become Entities and which live values follow them.
// The API keeps a `Fight` on the live item and calls `applyFight` for each request; each member gets `fightView`, built
// field by field for what they may see. Pure, with an injected RNG. Nothing here names any one game.

import type { CombatDef, FieldRule, ShowRule } from '../../../../tools/importer/src/gameset/combat.ts'
import { isHex } from '../hex.ts'
import { type Extent, covered, type Field, needsHex, type Shape, standing, within } from '../reach.ts'
import { bandName, hexesIn } from '../pieceRules.ts'
import type { Wall } from '../walls.ts'
import { attackRows, type AttackLine, matchRow, textOf, armsTable } from './attacks.ts'
import { act, correctValue, costs, newBattle, type Offer, offers, read, reckon, type Refusal, refusals, refusalsOf, resume, setCondition, setValue, type Placement } from './battle.ts'
import {
  beginBonus, beginMember, cardView, drawByHand, endMember, endRound, extraTurn, finishCard, holdCard, inARow, isJoker, mayPass, pairs,
  passCard, playable, playCard, playCombo, roundSpent, startCards, toDraw, useJoker as playJoker, type ComboCard,
} from './cards.ts'
import { declOf, type Engine, gameDecl, GameSetError, loadGameSet, rowOf } from './load.ts'
import { takePlaces, turnOrder } from './order.ts'
import { type CardWords, type FightCard, noteText, rollCards } from './rollCards.ts'
import { cardView as rollCardView, type RollCardView } from '../rollCard.ts'
import { RuleError, sameDice, STAY } from './run.ts'
import { tableSpace } from './space.ts'
import type { Answer, BattleState, ByHand, Entity, Goes, LogEntry, Outcome, Question, Rng, RowValues, ThrownDice, TurnOrder, Value } from './types.ts'

export type { AttackLine, CombatDef }

/** A live value as the live table stores it (api/src/live-props.ts). */
export type LiveValue = number | boolean | string | null | string[] | Record<string, number>
export type Counts = Record<string, number>

/** No rule of a fight reads the map: how far an action goes is held to it here, before the rules run (VTTER-240). */
const space = tableSpace()

/** The map a fight stands on: where its fighters are, and where a rule may put one, or none for one with no token to move. */
export interface FightField extends Field {
  /** Every hex a rule may move this fighter to. With `all`, even those a hidden token closes, which are never shown. */
  goes?: (entity: string, goes: Goes, all: boolean) => number[]
}

/** A GameSet's fight rules and the engine for the version it names. */
export interface FightRules { def: CombatDef; engine: Engine }

/** Reads a GameSet's fight file (data/gamesets/fights.json): its `combat` section and its version's rules, loaded and checked. */
export function loadFightRules(file: { combat: unknown; version: unknown }): FightRules {
  return { def: file.combat as CombatDef, engine: loadGameSet(file.version) }
}

/** The engine with rows added to Entity tables: the Game's characters and the adventure's foes. The version never changes. */
export function withRows(engine: Engine, rows: Record<string, Record<string, Record<string, unknown>>>): Engine {
  const tables = { ...engine.tables }
  for (const [table, added] of Object.entries(rows)) {
    const def = tables[table]
    if (!def) throw new GameSetError(`No table "${table}"`)
    tables[table] = { ...def, rows: { ...(def.rows ?? {}), ...added } }
  }
  return { ...engine, tables }
}

// --- Who is at the fight ---

export interface FightCharacter {
  id: string
  name: string
  /** Who controls it: an id the API keeps to itself. */
  owner: string
  sheet: Record<string, unknown>
  /** The sheet's maximums by name (sheet.json `maxima`). */
  maxima: Record<string, number | null>
  /** Its live values (character.json `live`). */
  live: Record<string, LiveValue>
}

export interface FightFoe {
  /** The adventure's foe id. */
  id: string
  name: string
  count: number
  /** Its stat block, as the adventure stores it. */
  block: Record<string, unknown>
}

/** Someone from the adventure who fights for a character (VTTER-232): their stat block, and whose turns they act on. */
export interface FightAlly {
  id: string
  name: string
  leader: string
  owner: string
  block: Record<string, unknown>
}

/** The table's live values and tokens as the fight starts. */
export interface FightTable {
  live: Record<string, LiveValue>
  bag: Counts
  pot: Counts
  apartHeld: number
  apartPot: number
  /** What was used that can be only once an adventure, by the live table's names. */
  used?: string[]
}

/** A request waiting on someone: an answer to a rule's question, or the target's roll. */
export type Pending =
  | { kind: 'question'; request: PausableRequest; by: string; draws: number[]; answers: Answer[]; question: Question; hand?: Hand
    /** The hexes the fighters stood in when it was asked for (VTTER-359). */
    hexes?: Record<string, number>
    /** The roll it answers, which still waits once this is done (VTTER-359). */
    after?: Extract<Pending, { kind: 'roll' }>
  }
  | { kind: 'roll'; request: ActRequest; by: string; target: string }
  /** What takes from everyone waits until every other player agrees (VTTER-374): the members asked, and those who have said yes. */
  | { kind: 'agree'; request: ActRequest; by: string; gm: boolean; asked: string[]; agreed: string[] }

/** Whoever throws their dice by hand in the request under way (VTTER-301), what they have thrown, and what they throw next. */
export interface Hand {
  id: string
  gm: boolean
  thrown: ThrownDice[]
  next?: ThrownDice[]
  /** The rolls already made, by how far past the fight's log they are. The table sees each as it lands. */
  rolls: { at: number; entry: RollEntry }[]
}

export interface Fight {
  state: BattleState
  /** The rows added to the engine's tables. */
  rows: Record<string, Record<string, Record<string, unknown>>>
  names: Record<string, string>
  /** Character Entity → who controls it. Foes are the GM's. */
  owners: Record<string, string>
  /** Character Entity → the attacks on its sheet, each a row of its own (VTTER-89). */
  attacks?: Record<string, AttackLine[]>
  pending?: Pending
  /** How many log entries have been dropped from the front, so a line keeps its number. */
  logStart: number
  /** By map: Entity → the token it is on that map (VTTER-262). The API joins them (api/src/fight-tokens.ts); no rule reads it. */
  tokens?: Record<string, Record<string, string>>
  /** The maps whose tokens the GM picked as the fight started (VTTER-306): no other token there is joined to a foe. */
  picked?: string[]
  /** Who the last action was aimed at (VTTER-240), until the turn moves on. */
  aimed?: { entity: string; targets: string[] }
}

/** The most log entries a fight keeps: the table log holds the rest of its history. */
export const FIGHT_LOG = 200

// --- Filling a row ---

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function pathGet(from: unknown, path: string): unknown {
  let v = from
  for (const key of path.split('.')) {
    if (Array.isArray(v) && /^\d+$/.test(key)) v = v[Number(key)]
    else if (isObject(v)) v = v[key]
    else return undefined
  }
  return v
}

const slug = (v: unknown) => String(v).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
function lookup(rows: unknown, key: unknown): unknown {
  if (Array.isArray(rows)) return rows.find((r) => isObject(r) && (r.id === key || r.name === key))
  if (isObject(rows) && typeof key === 'string') return rows[key]
  return undefined
}

function readDice(text: unknown): { dice?: string; bonus?: number } {
  const m = /(\d*)d(\d+)(?:\s*\+\s*(\d+))?/i.exec(String(text ?? ''))
  return m ? { dice: `${m[1] || 1}d${m[2]}`, bonus: Number(m[3] ?? 0) } : {}
}

/** One value of a row, by its rule. Undefined leaves the row's own value or the property's default. */
export function fieldValue(engine: Engine, table: string, name: string, rule: FieldRule,
  source: { sheet?: unknown; block?: unknown; maxima?: Record<string, number | null> }): unknown {
  let v: unknown = rule.sheet !== undefined ? pathGet(source.sheet, rule.sheet)
    : rule.field !== undefined ? pathGet(source.block, rule.field)
      : source.maxima?.[rule.max ?? ''] ?? undefined
  for (const other of rule.or ?? []) if (v === undefined || v === null || v === '') v = pathGet(source.block, other)
  if (rule.less !== undefined && typeof v === 'number') v -= rule.less
  if (rule.lookup !== undefined) v = lookup(rule.lookup, v)
  if (rule.path !== undefined) v = Array.isArray(v) && rule.lookup === undefined ? v.map((x) => pathGet(x, rule.path!)) : pathGet(v, rule.path)
  if (rule.lower && typeof v === 'string') v = v.toLowerCase()
  if (rule.slug && v != null) {
    const decl = declOf(engine, table, name)
    if (Array.isArray(v)) {
      const rows = decl?.table ? engine.tables[decl.table]?.rows ?? {} : undefined
      v = v.map(slug).filter((id) => !rows || Object.hasOwn(rows, id))
    } else v = slug(v)
  }
  if (rule.equals !== undefined) v = v === rule.equals
  if (rule.then !== undefined) v = v ? rule.then : rule.else
  if (rule.contains !== undefined) v = textOf(v).toLowerCase().includes(rule.contains.toLowerCase())
  if (rule.match !== undefined) {
    const decl = declOf(engine, table, name)
    const rows = decl?.table ? engine.tables[decl.table]?.rows ?? {} : {}
    v = matchRow(rule.match.filter((w) => Object.hasOwn(rows, w.id) || decl?.options?.includes(w.id)), v, rule.skip)
  }
  if (rule.dice !== undefined) v = readDice(v)[rule.dice]
  if (v === undefined || v === null || v === '') v = rule.default
  return v
}

/** An option of a list matched without case, as the live table and the engine spell the same ids differently. */
const matchOption = (options: readonly string[] | undefined, v: unknown) =>
  options ? options.find((o) => o.toLowerCase() === String(v).toLowerCase()) : String(v)

/** The live values a character brings in, written into its row. Conditions come back separately. */
function liveIn(rules: FightRules, live: Record<string, LiveValue>): { values: Record<string, unknown>; conditions: string[] } {
  const { def, engine } = rules
  const table = def.characters.table
  const values: Record<string, unknown> = {}
  const conditions: string[] = []
  for (const m of def.mirror) {
    const v = live[m.live]
    if (v === undefined || m.when !== undefined) continue
    if (m.value !== undefined && m.column !== undefined) {
      const decl = declOf(engine, table, m.value)
      const column = decl?.table ? engine.tables[decl.table]?.properties?.[m.column] : undefined
      values[m.value] = (Array.isArray(v) ? v : []).filter((x) => x !== '')
        .flatMap((x) => { const o = matchOption(column?.options, x); return o === undefined ? [] : [{ [m.column!]: o }] })
    } else if (m.value !== undefined) {
      const decl = declOf(engine, table, m.value)
      values[m.value] = typeof v === 'string' ? matchOption(decl?.options, v) ?? decl?.default : v
    } else if (m.condition !== undefined) {
      if (v === true) conditions.push(m.condition)
    } else if (m.conditions) {
      for (const c of Array.isArray(v) ? v : []) {
        const name = matchOption(Object.keys(engine.conditions), c)
        if (name) conditions.push(name)
      }
    } else if (m.colours !== undefined && isObject(v)) {
      for (const [colour, property] of Object.entries(m.colours)) values[property] = Number(v[colour] ?? 0)
    }
    if (m.apart !== undefined && isObject(v)) {
      const apartId = Object.keys(v).find((k) => !Object.hasOwn(m.colours ?? {}, k))
      values[m.apart] = apartId ? Number(v[apartId] ?? 0) : 0
    }
  }
  return { values, conditions: [...new Set(conditions)] }
}

/** A character's row, from its sheet and live values, and the conditions it comes with. */
export function characterRow(rules: FightRules, c: Pick<FightCharacter, 'sheet' | 'maxima' | 'live'>): { row: Record<string, unknown>; conditions: string[] } {
  const { def, engine } = rules
  const { table, fields } = def.characters
  const row: Record<string, unknown> = { ...rowOf(engine, table, def.characters.row) }
  for (const [name, rule] of Object.entries(fields)) {
    const v = fieldValue(engine, table, name, rule, { sheet: c.sheet, maxima: c.maxima })
    if (v !== undefined) row[name] = v
  }
  const fromLive = liveIn(rules, c.live)
  return { row: { ...row, ...fromLive.values }, conditions: fromLive.conditions }
}

/** Gives a character placed in a battle the attacks on its sheet: their rows, and the first one in hand. */
export function takeAttacks(rules: FightRules, rows: Fight['rows'], state: BattleState, id: string, sheet: Record<string, unknown>): AttackLine[] {
  const { table, attacks } = rules.def.characters
  if (!attacks) return []
  const arms = armsTable(rules.engine, table, attacks)
  const made = attackRows(withRows(rules.engine, rows), state, id, table, attacks, sheet)
  if (!made.lines.length) return []
  rows[arms] = { ...rows[arms], ...made.rows }
  Object.assign(rows[table]![id]!, { [attacks.lines]: made.lines.map((l) => l.row), [attacks.held]: made.lines[0]!.row })
  return made.lines
}

/** An ally's row: the one it starts from, what its stat block gives, and what every ally has. */
function allyRow(rules: FightRules, ally: FightAlly): Record<string, unknown> {
  const { def, engine } = rules
  if (!def.allies) throw new RuleError('Nobody fights for a character in this game')
  const { table } = def.characters
  const row: Record<string, unknown> = { ...rowOf(engine, table, def.allies.row) }
  for (const [name, rule] of Object.entries(def.allies.fields)) {
    const v = fieldValue(engine, table, name, rule, { block: ally.block })
    if (v !== undefined) row[name] = v
  }
  return { ...row, ...def.allies.set, [def.allies.leader]: ally.leader }
}

/**
 * Someone comes over to a character while the fight is on. With `from`, one of the foes of that stat block changes sides:
 * it leaves them, and what the fight has done to it comes along.
 */
export function joinFight(rules: FightRules, fight: Fight, ally: FightAlly, from?: string): Fight {
  const { def } = rules
  const ct = def.characters.table
  if (fight.names[ally.id] && fight.state.entities.some((e) => e.id === ally.id && e.inPlay)) throw new FightError(400, `${ally.name} is already in the fight`)
  const state = structuredClone(fight.state)
  const was = from === undefined ? undefined : state.entities.find((e) => e.table === def.foes.table && e.row === from && e.inPlay)
  if (was) refuseBusy(fight, was.id)
  const rows = { ...fight.rows, [ct]: { ...fight.rows[ct], [ally.id]: allyRow(rules, ally) } }
  const [added] = newBattle(withRows(rules.engine, rows), [{ id: ally.id, table: ct, row: ally.id, side: def.sides[0], at: state.entities.length, facing: 0 }], def.sides).entities
  for (const [name, rule] of Object.entries(def.allies!.fields)) {
    if (was && rule.less === undefined && Object.hasOwn(was.values, name)) added!.values[name] = was.values[name]!
  }
  if (was) was.inPlay = false
  state.entities = [...state.entities.filter((e) => e.id !== ally.id), added!]
  // It is the same creature on the map.
  const tokens = was && fight.tokens && Object.fromEntries(Object.entries(fight.tokens).map(([map, { [was.id]: token, ...rest }]) =>
    [map, token === undefined ? rest : { ...rest, [ally.id]: token }]))
  return { ...fight, ...(tokens ? { tokens } : {}), state, rows, names: { ...fight.names, [ally.id]: ally.name }, owners: { ...fight.owners, [ally.id]: ally.owner } }
}

/** Someone who is acting, or whom a question waits on, can't change sides or leave until that is done. */
function refuseBusy(fight: Fight, id: string) {
  const p = fight.pending
  const waits = p && (p.kind === 'roll' ? p.target === id || p.request.entity === id : p.kind === 'agree' ? p.request.entity === id : p.question.entity === id || askedOf(p.question) === id || ('entity' in p.request && p.request.entity === id))
  if (waits || fight.state.turn.active === id) throw new FightError(409, `Finish ${fight.names[id] ?? 'their'} turn first`)
}

/** An ally goes: it is out of play, as if the rules had taken it out. Nothing for one not in the fight. */
export function leaveFight(fight: Fight, id: string): Fight {
  if (!fight.state.entities.some((e) => e.id === id && e.inPlay)) return fight
  refuseBusy(fight, id)
  const state = structuredClone(fight.state)
  const e = state.entities.find((x) => x.id === id)!
  e.inPlay = false
  e.conditions = []
  state.log.push({ kind: 'removed', entity: id })
  // They walked away, so the token they were isn't marked as out (VTTER-306).
  const tokens = fight.tokens && Object.fromEntries(Object.entries(fight.tokens).map(([map, { [id]: _gone, ...rest }]) => [map, rest]))
  return trimLog({ ...fight, ...(tokens ? { tokens } : {}), state })
}

/**
 * A foe for a fight already under way (VTTER-305): its stat block, and what each of them is called where that is free. With no
 * names, as many as it counts are called what it is, numbered beside others of its kind.
 */
export interface FightArrival { foe: FightFoe; names?: string[] }

/** Who comes into a fight under way (VTTER-353). */
export interface Arrivals { foes?: FightArrival[]; characters?: FightCharacter[]; allies?: FightAlly[] }

/** What newcomers of a kind are called beside those there already: its plain name for a lone one, or the next numbers. */
function freshNames(foe: FightFoe, taken: Iterable<string>): string[] {
  const numbers = [...taken].flatMap((n) => (n === foe.name ? [1] : n.startsWith(`${foe.name} `) && /^\d+$/.test(n.slice(foe.name.length + 1)) ? [Number(n.slice(foe.name.length + 1))] : []))
  if (!numbers.length && foe.count === 1) return [foe.name]
  const from = Math.max(0, ...numbers) + 1
  return Array.from({ length: foe.count }, (_, i) => `${foe.name} ${from + i}`)
}

/**
 * Foes, characters and allies join a fight under way. When they first act is the GameSet's (`arrivals`), and it never touches the
 * turn being taken. A foe of a kind already in the fight has that kind's row, so its twins stay as they are. Gives the fight and
 * the new Entities' ids: the foes in the order asked, then the characters, then the allies.
 */
export function enterFight(rules: FightRules, fight: Fight, { foes: arrivals = [], characters = [], allies = [] }: Arrivals): { fight: Fight; ids: string[] } {
  const { def } = rules
  const ft = def.foes.table
  const ct = def.characters.table
  if (fight.state.over) throw new FightError(400, 'The fight is over')
  if (fight.pending) throw new FightError(409, 'Finish what is under way first')
  const rows: Fight['rows'] = { ...fight.rows, [ft]: { ...fight.rows[ft] }, [ct]: { ...fight.rows[ct] } }
  const names = { ...fight.names }
  const owners = { ...fight.owners }
  const attacks = { ...fight.attacks }
  const ids: string[] = []
  const placements: Placement[] = []
  for (const { foe, names: wanted } of arrivals) {
    rows[ft]![foe.id] ??= foeRow(rules, foe)
    for (const want of wanted ?? freshNames(foe, Object.values(names))) {
      const used = new Set(Object.values(names))
      let n = 1
      while (Object.hasOwn(names, `${foe.id}-${n}`) || (n === 1 && Object.hasOwn(names, foe.id))) n++
      let number = 1
      let name = want
      while (used.has(name)) name = `${foe.name} ${++number}`
      const id = `${foe.id}-${n}`
      names[id] = name
      ids.push(id)
      placements.push({ id, table: ft, row: foe.id, side: def.sides[1], at: fight.state.entities.length + placements.length, facing: 0 })
    }
  }
  const conditions: Record<string, string[]> = {}
  for (const c of characters) {
    if (fight.state.entities.some((e) => e.id === c.id)) throw new FightError(400, `${c.name} is already in the fight`)
    if (rowOf(rules.engine, ct, c.id)) throw new RuleError(`"${c.id}" is taken`)
    const made = characterRow(rules, c)
    rows[ct]![c.id] = made.row
    conditions[c.id] = made.conditions
    names[c.id] = c.name
    owners[c.id] = c.owner
    ids.push(c.id)
    placements.push({ id: c.id, table: ct, row: c.id, side: def.sides[0], at: fight.state.entities.length + placements.length, facing: 0 })
  }
  const state = structuredClone(fight.state)
  state.entities.push(...newBattle(withRows(rules.engine, rows), placements, def.sides).entities)
  for (const c of characters) {
    const lines = takeAttacks(rules, rows, state, c.id, c.sheet)
    if (lines.length) attacks[c.id] = lines
    state.entities.find((e) => e.id === c.id)!.conditions = conditions[c.id]!.map((name) => ({ name, carried: {} }))
  }
  let next: Fight = { ...fight, state, rows, names, owners, ...(Object.keys(attacks).length ? { attacks } : {}) }
  for (const ally of allies) {
    next = joinFight(rules, next, ally)
    ids.push(ally.id)
  }
  return { fight: { ...next, state: takePlaces(fightEngine(rules, next), next.state, space, ids, def.arrivals === 'this-round') }, ids }
}

/** Foes the GM took away leave the fight (VTTER-305), which is over once a Side has nobody left. */
export function removeFoes(fight: Fight, ids: string[]): Fight {
  const next = ids.reduce(leaveFight, fight)
  return next === fight ? next : settled(next)
}

/** The fight, over once a Side has nobody left in it. */
function settled(next: Fight): Fight {
  if (next.state.over) return next
  const sides = new Set(next.state.entities.filter((e) => e.inPlay).map((e) => String(e.values.side)))
  if (sides.size > 1) return next
  const winner = [...sides][0] ?? null
  return trimLog({ ...next, state: { ...next.state, over: { winner }, log: [...next.state.log, { kind: 'over', winner }] } })
}

/** A foe's row: the GameSet's of that id, which wins, over its stat block. */
function foeRow(rules: FightRules, foe: Pick<FightFoe, 'id' | 'block'>): Record<string, unknown> {
  const { def, engine } = rules
  const row: Record<string, unknown> = {}
  for (const [name, rule] of Object.entries(def.foes.fields)) {
    const v = fieldValue(engine, def.foes.table, name, rule, { block: foe.block })
    if (v !== undefined) row[name] = v
  }
  return { ...row, ...rowOf(engine, def.foes.table, foe.id) }
}

/** Names a foe Entity: the foe's name, numbered when there are several. */
const foeEntities = (foe: FightFoe) =>
  Array.from({ length: foe.count }, (_, i) => ({ id: foe.count > 1 ? `${foe.id}-${i + 1}` : foe.id, name: foe.count > 1 ? `${foe.name} ${i + 1}` : foe.name }))

/**
 * A new fight: each character's row from its sheet and live values, each foe's from the GameSet's row of that id (which
 * wins) and its stat block, the table's values and tokens, the GM's setup choices, then the deck shuffled and the hands
 * dealt, still to draw.
 */
export function buildFight(rules: FightRules, input: {
  characters: FightCharacter[]
  foes: FightFoe[]
  allies?: FightAlly[]
  table: FightTable
  setup: Record<string, string>
}, rng: Rng): Fight {
  const { def, engine: base } = rules
  if (!input.characters.length) throw new RuleError('A fight needs a character')
  if (!input.foes.some((f) => f.count > 0)) throw new RuleError('A fight needs a foe')
  const ct = def.characters.table
  const ft = def.foes.table
  const rows: Fight['rows'] = { [ct]: {}, [ft]: {} }
  const names: Record<string, string> = {}
  const owners: Record<string, string> = {}
  const conditions: Record<string, string[]> = {}
  const placements: Placement[] = []
  for (const c of input.characters) {
    if (rowOf(base, ct, c.id)) throw new RuleError(`"${c.id}" is taken`)
    const made = characterRow(rules, c)
    rows[ct]![c.id] = made.row
    conditions[c.id] = made.conditions
    names[c.id] = c.name
    owners[c.id] = c.owner
    placements.push({ id: c.id, table: ct, row: c.id, side: def.sides[0], at: placements.length, facing: 0 })
  }
  for (const ally of input.allies ?? []) {
    if (names[ally.id] || rowOf(base, ct, ally.id)) throw new RuleError(`"${ally.id}" is taken`)
    rows[ct]![ally.id] = allyRow(rules, ally)
    names[ally.id] = ally.name
    owners[ally.id] = ally.owner
    placements.push({ id: ally.id, table: ct, row: ally.id, side: def.sides[0], at: placements.length, facing: 0 })
  }
  for (const foe of input.foes) {
    if (foe.count < 1) continue
    if (rows[ft]![foe.id]) throw new RuleError(`The foe "${foe.id}" is listed twice`)
    rows[ft]![foe.id] = foeRow(rules, foe)
    for (const e of foeEntities(foe)) {
      if (names[e.id]) throw new RuleError(`"${e.id}" is taken`)
      names[e.id] = e.name
      placements.push({ id: e.id, table: ft, row: foe.id, side: def.sides[1], at: placements.length, facing: 0 })
    }
  }
  let state = newBattle(withRows(base, rows), placements, def.sides)
  const attacks: Record<string, AttackLine[]> = {}
  for (const c of input.characters) {
    const lines = takeAttacks(rules, rows, state, c.id, c.sheet)
    if (lines.length) attacks[c.id] = lines
  }
  const engine = withRows(base, rows)
  for (const e of state.entities) e.conditions = (conditions[e.id] ?? []).map((name) => ({ name, carried: {} }))
  const game: Record<string, Value> = {}
  for (const t of def.table) {
    const v = input.table.live[t.live]
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') game[t.game] = v
  }
  for (const [colour, property] of Object.entries(def.bag ?? {})) game[property] = input.table.bag[colour] ?? 0
  for (const [colour, property] of Object.entries(def.pot ?? {})) game[property] = input.table.pot[colour] ?? 0
  if (def.apart) {
    game[def.apart.held] = input.table.apartHeld
    game[def.apart.pot] = input.table.apartPot
  }
  for (const [what, property] of Object.entries(def.once ?? {})) game[property] = input.table.used?.includes(what) ?? false
  for (const s of def.setup) {
    const chosen = input.setup[s.game]
    if (chosen === undefined) continue
    if (!Object.hasOwn(s.options, chosen)) throw new RuleError(`${s.label} is one of ${Object.keys(s.options).join(', ')}`)
    game[s.game] = chosen
  }
  state = { ...state, game: { ...state.game, ...game } }
  state = startCards(engine, state, space, rng)
  return { state, rows, names, owners, attacks, logStart: 0 }
}

/** The engine a stored fight runs on. */
export const fightEngine = (rules: FightRules, fight: Fight) => withRows(rules.engine, fight.rows)

// --- What follows the fight back to the live table ---

export interface FightLive {
  /** By character id, the live values the fight changed. */
  characters: Record<string, Record<string, LiveValue>>
  table: Record<string, LiveValue>
  bag: Counts
  pot: Counts
  apartPot: number
  used: string[]
}

/** What the live table says of a live property: its option ids, and the id of the tokens held apart. */
export type LiveShapes = Record<string, { options?: string[]; apart?: string }>

/**
 * The live values as the fight has them now, for the live table. `shapes` gives each live property's option ids, so
 * a value is written the way the live table spells it.
 */
export function fightLive(rules: FightRules, fight: Fight, shapes: LiveShapes): FightLive {
  const { def } = rules
  const engine = fightEngine(rules, fight)
  const state = fight.state
  const value = (e: Entity, name: string) => read(engine, state, space, e.id, name)
  const game = (name: string): Value => (Object.hasOwn(state.game, name) ? state.game[name]! : (gameDecl(engine, name)?.default ?? null) as Value)
  const characters: FightLive['characters'] = {}
  for (const e of state.entities) {
    if (e.table !== def.characters.table || !Object.hasOwn(fight.owners, e.id)) continue
    const out: Record<string, LiveValue> = {}
    const has = (c: string) => e.conditions.some((x) => x.name === c)
    for (const m of def.mirror) {
      const opts = shapes[m.live]?.options
      if (m.when !== undefined) {
        if (value(e, m.when) === true) out[m.live] = matchOption(opts, m.set) ?? m.set!
      } else if (m.value !== undefined && m.column !== undefined) {
        const rows = value(e, m.value)
        out[m.live] = (Array.isArray(rows) ? rows : []).flatMap((r) => {
          const o = matchOption(opts, (r as RowValues)[m.column!])
          return o === undefined ? [] : [o]
        })
      } else if (m.value !== undefined) {
        const v = value(e, m.value)
        out[m.live] = typeof v === 'string' ? matchOption(opts, v) ?? v : (v as LiveValue)
      } else if (m.condition !== undefined) out[m.live] = has(m.condition)
      else if (m.conditions) {
        out[m.live] = e.conditions.flatMap((c) => { const o = opts ? matchOption(opts, c.name) : undefined; return o ? [o] : [] })
      } else if (m.colours !== undefined) {
        const tokens: Counts = {}
        for (const [colour, property] of Object.entries(m.colours)) tokens[colour] = Number(value(e, property) ?? 0)
        const apartId = shapes[m.live]?.apart
        if (m.apart !== undefined && apartId !== undefined) tokens[apartId] = Number(value(e, m.apart) ?? 0)
        out[m.live] = tokens
      }
    }
    characters[e.id] = out
  }
  const table: Record<string, LiveValue> = {}
  for (const t of def.table) table[t.live] = game(t.game) as LiveValue
  const counts = (map?: Record<string, string>) => Object.fromEntries(Object.entries(map ?? {}).map(([c, p]) => [c, Number(game(p) ?? 0)]))
  return {
    characters, table, bag: counts(def.bag), pot: counts(def.pot), apartPot: def.apart ? Number(game(def.apart.pot) ?? 0) : 0,
    used: Object.entries(def.once ?? {}).filter(([, p]) => game(p) === true).map(([what]) => what),
  }
}

/**
 * A change made at the live table beside the fight (a value set by hand, a token action) taken into it, so the two agree:
 * each character's mirrored values and the conditions the live table follows, and the table's values and tokens.
 */
export function fightTakesLive(rules: FightRules, fight: Fight, live: { characters: Record<string, Record<string, LiveValue>>; table?: FightTable },
  shapes: LiveShapes): Fight {
  const { def, engine } = rules
  // The conditions the live table follows: a flag's, and those a live set can name.
  const followed = new Set<string>()
  for (const m of def.mirror) {
    if (m.condition !== undefined) followed.add(m.condition)
    if (m.conditions) for (const c of Object.keys(engine.conditions)) if (matchOption(shapes[m.live]?.options, c)) followed.add(c)
  }
  const state = structuredClone(fight.state)
  for (const e of state.entities) {
    const values = live.characters[e.id]
    if (!values || !Object.hasOwn(fight.owners, e.id)) continue
    const taken = liveIn(rules, values)
    e.values = { ...e.values, ...(taken.values as Record<string, Value>) }
    e.conditions = [
      ...e.conditions.filter((c) => !followed.has(c.name)),
      ...taken.conditions.filter((c) => followed.has(c)).map((name) => ({ name, carried: {} })),
    ]
  }
  if (live.table) {
    for (const t of def.table) {
      const v = live.table.live[t.live]
      if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') state.game[t.game] = v
    }
    for (const [colour, property] of Object.entries(def.bag ?? {})) state.game[property] = live.table.bag[colour] ?? 0
    for (const [colour, property] of Object.entries(def.pot ?? {})) state.game[property] = live.table.pot[colour] ?? 0
    if (def.apart) {
      state.game[def.apart.held] = live.table.apartHeld
      state.game[def.apart.pot] = live.table.apartPot
    }
    for (const [what, property] of Object.entries(def.once ?? {})) state.game[property] = live.table.used?.includes(what) ?? false
  }
  return { ...fight, state }
}

// --- Requests ---

/** `byHand`: whoever asks throws their own dice for it (VTTER-301), so it stops at each of their rolls. */
export type ActRequest = {
  do: 'act'; entity: string; action: string; row?: string; target?: string; targets?: string[]; die?: number; byHand?: true
  /** The hex picked for an area on the map (VTTER-240): who is in it is worked out here, never taken from the request. */
  hex?: number
  /** A hex the way a wall runs from that one (VTTER-372). */
  towards?: number
  /** The hexes that wall covers. Worked out here: one in a request is dropped. */
  cells?: number[]
}
export type PausableRequest =
  | ActRequest
  | { do: 'begin'; entity: string; byHand?: true }
  | { do: 'draw'; hand: string; byHand?: true }
  | { do: 'condition'; entity: string; condition: string; on: boolean }
  | { do: 'set'; game: string; value: Value }
  | { do: 'correct'; entity: string; property: string; value: number }

export type FightRequest =
  | PausableRequest
  /** With `byHand` on one of these, so are the dice of a turn of theirs that it starts. */
  | { do: 'play'; hand: string; card: string; byHand?: true }
  | { do: 'combo'; cards: [ComboCard, ComboCard]; byHand?: true }
  | { do: 'bonus'; entity: string }
  | { do: 'endTurn'; byHand?: true }
  /** Gives up what is left of one thing the turn has to spend (VTTER-310). */
  | { do: 'skip'; property: string; byHand?: true }
  | { do: 'finish'; byHand?: true }
  | { do: 'hold'; hand: string; card: string; replace?: string }
  | { do: 'pass'; hand: string; card: string; to: string }
  | { do: 'joker'; hand: string; target: string }
  | { do: 'extra'; hand: string }
  | { do: 'endRound' }
  | { do: 'answer'; value: Answer }
  | { do: 'roll'; byHand?: true }
  /** Says yes or no to what another player asked of everyone (VTTER-374). */
  | { do: 'agree'; yes: boolean }
  /** The dice waiting to be thrown by hand are thrown (VTTER-301). It never says how they land. */
  | { do: 'throw' }
  | { do: 'cancel' }
  /** The GM shows the table rolls only they saw, by their lines in the log. */
  | { do: 'share'; rolls: number[] }

/** Who asks: the GM controls every foe and may act for anyone; a player controls their own characters. */
export interface Viewer { id: string; gm: boolean }

/** A request that may not be made by this member (403), or can't be made now (400). */
export class FightError extends Error {
  readonly status: 403 | 400 | 409
  constructor(status: 403 | 400 | 409, message: string) {
    super(message)
    this.status = status
  }
}

/** Who a question is for: where someone goes is asked of whoever moves them (VTTER-359). */
const askedOf = (q: Question): string => (q.kind === 'place' ? q.by : q.entity)

const controls = (fight: Fight, viewer: Viewer, entity: string) => viewer.gm || fight.owners[entity] === viewer.id

function handOf(fight: Fight, key: string) {
  const hand = fight.state.cards?.hands[key]
  if (!hand) throw new FightError(400, `No hand "${key}"`)
  return hand
}
const controlsHand = (fight: Fight, viewer: Viewer, key: string) => handOf(fight, key).members.some((m) => controls(fight, viewer, m))
/** Whose sleeve it is: its player's, or the GM's where no player has it, as with a foe's. Nobody else is sent its cards or plays them (VTTER-264). */
const ownsSleeve = (fight: Fight, viewer: Viewer, key: string) =>
  handOf(fight, key).members.some((m) => (fight.owners[m] === undefined ? viewer.gm : fight.owners[m] === viewer.id))
/**
 * Whether this member may name this card of a hand. In someone else's, only one that isn't up its sleeve: any other card gets the
 * same answer, so asking for cards by name never tells what is up there. A player may name none of a foe's.
 */
const mayName = (fight: Fight, viewer: Viewer, key: string, card: string) => ownsSleeve(fight, viewer, key)
  || ((viewer.gm || handOf(fight, key).members.some((m) => fight.owners[m] !== undefined)) && handOf(fight, key).cards.includes(card))
const forbid = (allowed: boolean) => { if (!allowed) throw new FightError(403, 'That isn\'t yours to do') }

/** Whether this member may make the request. Throws a 403 FightError if not. */
export function checkAllowed(fight: Fight, request: FightRequest, viewer: Viewer): void {
  const pending = fight.pending
  if (pending && !['answer', 'roll', 'agree', 'throw', 'cancel', 'share'].includes(request.do)) {
    throw new FightError(409, `Waiting for ${pending.kind === 'agree' ? 'everyone to agree' : fight.names[pending.kind === 'roll' ? pending.target : askedOf(pending.question)] ?? 'an answer'}`)
  }
  switch (request.do) {
    case 'act': case 'begin': case 'bonus': return forbid(controls(fight, viewer, request.entity))
    case 'condition': case 'set': case 'correct': case 'share': return forbid(viewer.gm)
    case 'draw': case 'joker': case 'extra': return forbid(controlsHand(fight, viewer, request.hand))
    case 'play': case 'pass': return forbid(controlsHand(fight, viewer, request.hand) && mayName(fight, viewer, request.hand, request.card))
    case 'hold':
      return forbid(controlsHand(fight, viewer, request.hand) && mayName(fight, viewer, request.hand, request.card)
        && (request.replace === undefined || ownsSleeve(fight, viewer, request.hand)))
    case 'combo': return forbid(request.cards.some((c) => controls(fight, viewer, c.member)) && request.cards.every((c) => mayName(fight, viewer, c.hand, c.card)))
    case 'endTurn': case 'skip': return forbid(fight.state.turn.active !== null && controls(fight, viewer, fight.state.turn.active))
    case 'finish': {
      const play = fight.state.cards?.plays.at(-1)
      return forbid(viewer.gm || (!!play && (handOf(fight, play.hand).members.some((m) => controls(fight, viewer, m))
        || (play.combo?.members ?? []).some((m) => controls(fight, viewer, m)))))
    }
    case 'endRound': return forbid(viewer.gm)
    case 'answer':
      if (pending?.kind !== 'question' || pending.question.kind === 'throw') throw new FightError(400, 'Nothing is asked')
      return forbid(controls(fight, viewer, askedOf(pending.question)))
    case 'roll':
      if (pending?.kind !== 'roll') throw new FightError(400, 'Nobody is to roll')
      return forbid(controls(fight, viewer, pending.target))
    case 'agree':
      if (pending?.kind !== 'agree') throw new FightError(400, 'Nothing is asked')
      // Nobody says it for a player, the GM included.
      return forbid(pending.asked.includes(viewer.id) && !pending.agreed.includes(viewer.id))
    case 'throw':
      if (pending?.kind !== 'question' || pending.question.kind !== 'throw') throw new FightError(400, 'There are no dice to throw')
      return forbid(viewer.gm || pending.hand?.id === viewer.id)
    case 'cancel':
      if (!pending) throw new FightError(400, 'Nothing is waiting')
      // The table has seen those dice.
      if (hasThrown(pending)) throw new FightError(400, 'The dice are thrown')
      return forbid(viewer.gm || pending.by === viewer.id)
  }
}

const hasThrown = (p: Pending) => p.kind === 'question' && !!p.hand?.rolls.length

function runPausable(engine: Engine, state: BattleState, request: PausableRequest, rng: Rng, answers: Answer[], hand?: ByHand, hexes?: Record<string, number>): Outcome {
  // A rule may move a token from the hex it was in when the request was made (VTTER-359).
  const space = tableSpace(hexes)
  switch (request.do) {
    case 'act': {
      const { do: _do, byHand: _byHand, hex: _hex, towards: _towards, cells: _cells, ...rest } = request
      return act(engine, state, space, rest, rng, answers, hand)
    }
    case 'begin': return beginMember(engine, state, space, request.entity, rng, answers, hand)
    case 'draw': return drawByHand(engine, state, space, request.hand, rng, answers, hand)
    case 'condition': return setCondition(engine, state, space, request.entity, request.condition, request.on, rng, answers)
    case 'set': return setValue(engine, state, space, null, request.game, request.value, rng, answers)
    case 'correct': return correctValue(engine, state, space, request.entity, request.property, request.value, rng, answers)
  }
}

/** Runs a request that may stop for an answer: the fight with its new state, or waiting for that answer. */
function pausable(engine: Engine, fight: Fight, request: PausableRequest, by: string, rng: Rng, answers: Answer[] = [], draws: number[] = [], hand?: Hand, hexes?: Record<string, number>): Fight {
  const theirs = theirRolls(fight, hand)
  const out = runPausable(engine, fight.state, request, resume(rng, draws), answers, hand && { theirs, thrown: hand.thrown }, hexes)
  if (out.pending) {
    const { next: _thrown, ...kept } = hand ?? { id: '', gm: false, thrown: [], rolls: [] }
    const next = out.pending.kind === 'throw' && hand ? together(engine, fight.state, request, answers, out.draws, { theirs, thrown: hand.thrown }, hexes) : []
    const rolls = out.log.flatMap((entry, at) => (entry.kind === 'roll' ? [{ at, entry }] : []))
    return {
      ...fight,
      pending: {
        kind: 'question', request, by, draws: out.draws, answers, question: out.pending, ...(hexes ? { hexes } : {}),
        ...(hand ? { hand: { ...kept, rolls, ...(next.length ? { next } : {}) } } : {}),
      },
    }
  }
  const { pending: _done, ...rest } = fight
  // What it raises stands once all of it is done.
  const raised: LogEntry[] = request.do === 'act' && request.cells ? [{ kind: 'raised', entity: request.entity, action: request.action, cells: request.cells, round: out.state.turn.round }] : []
  return { ...rest, state: raised.length ? { ...out.state, log: [...out.state.log, ...raised] } : out.state }
}

/** Goes on with a request that waited, now it has one more answer or throw. A roll it was an answer to waits again once it is done. */
function goOn(rules: FightRules, engine: Engine, fight: Fight, p: Extract<Pending, { kind: 'question' }>, rng: Rng, answers: Answer[], hand?: Hand): Fight {
  const next = trimLog(afterAct(rules, pausable(engine, { ...fight, pending: undefined }, p.request, p.by, rng, answers, p.draws, hand, p.hexes), p.request, rng))
  return waitAgain(next, p.after)
}

/** The fight with the roll that waits put back: behind a question, or at once. Not when the fight is over, or its target out of it. */
function waitAgain(fight: Fight, after: Extract<Pending, { kind: 'roll' }> | undefined): Fight {
  if (!after) return fight
  if (fight.pending?.kind === 'question') return { ...fight, pending: { ...fight.pending, after } }
  return fight.state.over || !fight.state.entities.some((e) => e.id === after.target && e.inPlay) ? fight : { ...fight, pending: after }
}

// --- An answer to an action whose target has still to roll (VTTER-359) ---

/** Whether the GameSet lets this action answer what waits on its target's roll. */
const mayAnswer = (rules: FightRules, p: Extract<Pending, { kind: 'roll' }>, action: string) => rules.def.answers?.[action]?.includes(p.request.action) ?? false

/** Takes an any-time action that answers another, for its target alone, before that target rolls. */
function answerRoll(rules: FightRules, fight: Fight, after: Extract<Pending, { kind: 'roll' }>, request: ActRequest, viewer: Viewer, rng: Rng, field?: FightField): Fight {
  forbid(controls(fight, viewer, request.entity))
  if ((request.target ?? request.entity) !== after.target || request.targets) throw new FightError(400, `It can only be for ${fight.names[after.target] ?? after.target} now`)
  const { pending: _roll, ...free } = fight
  return waitAgain(applyFight(rules, free, request, viewer, rng, field), after)
}

/** The answers one member may give now, each aimed at whoever has still to roll. */
function answersIn(rules: FightRules, engine: Engine, fight: Fight, viewer: Viewer, field?: Field): ActionView[] {
  const p = fight.pending
  if (p?.kind !== 'roll' || !rules.def.answers || fight.state.over) return []
  return fight.state.entities.filter((e) => e.inPlay && controls(fight, viewer, e.id)).flatMap((e) => offers(engine, fight.state, space, e.id).flatMap((o): ActionView[] => {
    if (!mayAnswer(rules, p, o.action) || !(o.targets ? o.targets.includes(p.target) : e.id === p.target)) return []
    const { targets } = aimView(rules, engine, fight.state, field, e.id, o)
    if (targets && !targets.includes(p.target)) return []
    return [{
      entity: e.id, action: o.action, label: actionName(rules.def, o.action), ...(o.row !== undefined ? { row: o.row } : {}), many: false, anyTime: true,
      ...costView(rules.def, engine, fight.state, e, o), targets: o.targets ? [p.target] : null,
    }]
  }))
}

/** The rolls someone throws themselves: their own characters', or for the GM every one their request makes. */
const theirRolls = (fight: Fight, hand: Hand | undefined): ByHand['theirs'] => (entity, by) =>
  !!hand && (hand.gm || (by !== 'gm' && fight.owners[entity] === hand.id))

/** The rolls tried to see which dice go together: everything low, everything middling, and high and low by turns. */
const TRIALS = [() => 0, () => 0.5, (n: number) => (n % 2 ? 0 : 0.95)]

/**
 * The dice thrown together from here (VTTER-301): the rolls that come next however the dice fall, such as a check's die and
 * its extra dice, but not one that waits for how those fall. If it is ever wrong, the run stops again and nothing is lost.
 */
function together(engine: Engine, state: BattleState, request: PausableRequest, answers: Answer[], draws: number[], hand: ByHand, hexes?: Record<string, number>): ThrownDice[] {
  const lists = TRIALS.map((trial) => {
    let n = 0
    const only: ThrownDice[] = []
    try {
      runPausable(engine, state, request, resume(() => trial(n++), draws), answers, { ...hand, only }, hexes)
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
    }
    return only.slice(hand.thrown.length)
  })
  const first = lists[0]!
  const same = first.findIndex((dice, i) => !lists.every((l) => sameDice(l[i], dice)))
  return same < 0 ? first : first.slice(0, same)
}

/** Whether a game value is what a line of combat.json asks. */
const holds = (engine: Engine, state: BattleState, when: { game: string; is: string }) =>
  (state.game[when.game] ?? gameDecl(engine, when.game)?.default) === when.is

/** An action a foe aims at a character waits for its player to roll, under the GameSet's `targetRolls`. */
function waitsForTarget(rules: FightRules, fight: Fight, request: ActRequest, viewer: Viewer): string | undefined {
  const rolls = rules.def.targetRolls
  if (!rolls || request.target === undefined || request.targets?.length) return undefined
  if (!holds(rules.engine, fight.state, rolls)) return undefined
  const owner = fight.owners[request.target]
  if (owner === undefined || owner === viewer.id || fight.owners[request.entity] !== undefined) return undefined
  // Only what the engine would take: an action not offered is refused now, not when the player rolls.
  const engine = fightEngine(rules, fight)
  const offer = offers(engine, fight.state, space, request.entity).find((o) => o.action === request.action && o.row === request.row)
  if (!offer?.targets?.includes(request.target)) throw new FightError(400, `${request.action} isn't possible now`)
  return request.target
}

/**
 * The other players an action asks first, because it takes from them too, by the GameSet's `agree` (VTTER-374): everyone else with a
 * character in the fight. None for any other action, and none where nobody else plays.
 */
function whoAgrees(rules: FightRules, fight: Fight, request: ActRequest, viewer: Viewer): string[] {
  if (!rules.def.agree || !Object.hasOwn(rules.def.agree, request.action)) return []
  const { side } = fight.state.entities.find((e) => e.id === request.entity)?.values ?? {}
  const others = fight.state.entities.filter((e) => e.values.side === side).flatMap((e) => fight.owners[e.id] ?? []).filter((id) => id !== viewer.id)
  if (!others.length) return []
  // Only what the engine would take: what isn't offered is refused before anyone is asked.
  const offer = offers(fightEngine(rules, fight), fight.state, space, request.entity).find((o) => o.action === request.action && o.row === request.row)
  if (!offer || (offer.targets && (request.target === undefined || !offer.targets.includes(request.target)))) throw new FightError(400, `${actionName(rules.def, request.action)} isn't possible now`)
  return [...new Set(others)]
}

/** The fight with a line to whoever is aimed at. Only what goes somewhere on a map draws one: a chip handed over doesn't. */
function showsAim(rules: FightRules, fight: Fight, { entity, action, target, targets = target === undefined ? [] : [target] }: ActRequest): Fight {
  return targets.length && rules.def.aims?.actions[action] ? { ...fight, aimed: { entity, targets } } : fight
}

/** How far an action goes for whoever takes it, by the GameSet's `aims`, or undefined for one that no distance limits. */
function aimOf(rules: FightRules, engine: Engine, state: BattleState, field: Field, entity: string, action: string): Extent | undefined {
  const { aims } = rules.def
  const rule = aims?.actions[action]
  if (!rule) return undefined
  const band = rule.reach === undefined ? undefined : reckon(engine, state, space, entity, rule.reach)
  const reach = field.ranges.find((b) => b.id === band)
  const shape: Shape | undefined = rule.shape === 'burst' ? { kind: 'burst', hexes: hexesIn(field, rule.size ?? 0) }
    : rule.shape === 'cone' ? { kind: 'cone', angle: rule.angle ?? 0 }
    : rule.shape === 'strip' ? { kind: 'strip', hexes: hexesIn(field, rule.size ?? 0) } : rule.shape && { kind: rule.shape }
  return { ...(reach ? { reach } : {}), ...(shape ? { shape } : {}) }
}

/**
 * Holds an action to how far it reaches on the map, for whoever asks: nobody attacks past that, the GM included. An area's targets
 * are worked out from where the tokens are. A fighter with no token this member may see is never refused, and is refused no
 * differently from one that has none, so the answer can't tell of a hidden one.
 */
function takeAim(rules: FightRules, fight: Fight, request: ActRequest, field: Field | undefined): ActRequest {
  const { hex, towards, cells: _sent, ...plain } = request
  const engine = fightEngine(rules, fight)
  const goes = field && fight.state.entities.some((e) => e.id === request.entity) ? aimOf(rules, engine, fight.state, field, request.entity, request.action) : undefined
  if (!field || !goes) return plain
  const from = field.at[request.entity]
  if (goes.shape?.kind === 'strip') {
    // One with no token on the map has nowhere to raise it from, so the table places it.
    if (from === undefined) return plain
    if (hex === undefined || towards === undefined || towards === hex || !isHex(field.grid, towards)) throw new FightError(400, 'Pick a hex for it to start in, and the way it runs')
    const area = covered(field, goes, from, hex, towards)
    if ('why' in area) throw new FightError(400, area.why)
    return { ...plain, cells: area.cells }
  }
  const named = request.targets ?? (request.target === undefined ? [] : [request.target])
  if (goes.shape && from !== undefined && (hex !== undefined || !needsHex(goes.shape) || named.some((t) => field.at[t] !== undefined))) {
    const area = covered(field, goes, from, hex)
    if ('why' in area) throw new FightError(400, area.why)
    const offer = offers(engine, fight.state, space, request.entity).find((o) => o.action === request.action && o.row === request.row)
    if (!offer?.targets) throw new FightError(400, `${request.action} isn't possible now`)
    const caught = within(field.at, area.cells, offer.targets)
    const outside = named.find((t) => field.at[t] !== undefined && !caught.includes(t))
    if (outside !== undefined) throw new FightError(400, `${fight.names[outside] ?? outside} isn't in that area`)
    // Whoever has no token to go by is in it if they say so.
    const targets = [...caught, ...named.filter((t) => field.at[t] === undefined)]
    if (!targets.length) throw new FightError(400, 'Nobody is in that area')
    return { ...plain, targets }
  }
  for (const target of named) {
    const stands = standing(field, goes.reach, request.entity, target)
    if (typeof stands === 'object') throw new FightError(400, `${fight.names[target] ?? target}: ${stands.why}`)
  }
  return plain
}

// --- A turn that ends by itself (VTTER-310) ---

/** One thing the turn under way has to spend: how much is left, and whether anything can use it now. */
export interface SpendView {
  id: string; label: string; left: number; usable: boolean
  /** The turn ends without waiting for it (VTTER-354). */
  extra?: true
}

const turnRule = (rules: FightRules, s: BattleState, entity: string | null) => {
  const table = s.entities.find((e) => e.id === entity)?.table
  return table === undefined ? undefined : rules.def.turns?.[table]
}

/** What the turn under way has left, by the GameSet's `turns`, or undefined where the GameSet says nothing of it. */
function spendsOf(rules: FightRules, engine: Engine, s: BattleState): SpendView[] | undefined {
  const active = s.turn.active
  const rule = turnRule(rules, s, active)
  if (!rule || active === null) return undefined
  const paid = new Set(offers(engine, s, space, active).filter((o) => engine.actions[o.action]!.timing !== 'any-time')
    .flatMap((o) => costs(engine, s, space, active, o).map(([property]) => property)))
  return rule.spend.map(({ value, label, extra }) => {
    const left = Number(read(engine, s, space, active, value))
    return { id: value, label, left, usable: left > 0 && paid.has(value), ...(extra ? { extra: true as const } : {}) }
  })
}

/** Whether a turn still has something to wait for: what nothing can use counts as spent, and what is `extra` never holds it up. */
const waitsOn = (spends: SpendView[]) => spends.some((x) => x.usable && !x.extra)

/** Whether the turn under way has nothing more to give. */
function turnIsSpent(rules: FightRules, engine: Engine, s: BattleState): boolean {
  const spends = spendsOf(rules, engine, s)
  if (!spends || waitsOn(spends)) return false
  const wait = turnRule(rules, s, s.turn.active)?.waitFor ?? []
  return !offers(engine, s, space, s.turn.active!).some((o) => wait.includes(o.action))
}

/** Puts the card away once everyone on it has acted, so whatever it interrupted goes on. A bonus action still to take keeps it. */
function putAway(engine: Engine, s: BattleState): BattleState {
  const play = s.cards?.plays.at(-1)
  if (!play || s.over || s.turn.active || play.bonus || play.waiting.some((id) => s.entities.some((e) => e.id === id && e.inPlay))) return s
  return finishCard(engine, s, space)
}

/** Ends the turn under way, and its card with it where the GameSet's turns end by themselves. */
function endsTurn(rules: FightRules, engine: Engine, s: BattleState, rng: Rng): BattleState {
  const byItself = turnRule(rules, s, s.turn.active) !== undefined
  const ended = endMember(engine, s, space, rng)
  return byItself ? putAway(engine, ended) : ended
}

/** The fight once whoever acts has done something: over to the next when that was the last of their turn. */
function afterAct(rules: FightRules, fight: Fight, request: PausableRequest, rng: Rng): Fight {
  if (request.do !== 'act' || fight.pending || fight.state.over || fight.state.turn.active !== request.entity) return fight
  const engine = fightEngine(rules, fight)
  // What can be done at any time never ends a turn, unless the turn stayed open for it.
  if (engine.actions[request.action]?.timing === 'any-time' && !turnRule(rules, fight.state, request.entity)?.waitFor?.includes(request.action)) return fight
  return turnIsSpent(rules, engine, fight.state) ? { ...fight, state: endsTurn(rules, engine, fight.state, rng) } : fight
}

/** The action a player's token takes by moving in this fight (VTTER-307), or undefined when a move costs nothing. */
export const moveOf = (rules: FightRules, fight: Fight, entity: string): string | undefined =>
  (fight.state.over ? undefined : turnRule(rules, fight.state, fight.state.entities.find((e) => e.id === entity && e.inPlay)?.id ?? null)?.move)

/** What a fighter's rules add to how far their token goes in one Move, which may be less than nothing (VTTER-359). */
export function strideOf(rules: FightRules, fight: Fight, entity: string): number {
  const stride = turnRule(rules, fight.state, entity)?.stride
  return stride === undefined || fight.state.over ? 0 : Number(read(fightEngine(rules, fight), fight.state, space, entity, stride))
}

/** Whether a fighter's token may pass through those who would stop it, as its rules have it now (VTTER-359). */
export function passesFoes(rules: FightRules, fight: Fight, entity: string): boolean {
  const passes = turnRule(rules, fight.state, entity)?.passes
  return passes !== undefined && !fight.state.over && read(fightEngine(rules, fight), fight.state, space, entity, passes) === true
}

/** Where the tokens a request's rules moved went, in order (VTTER-359). */
export function movedBy(before: Fight, after: Fight): { entity: string; to: number }[] {
  const from = Math.max(0, before.logStart + before.state.log.length - after.logStart)
  return after.state.log.slice(from).flatMap((entry) => (entry.kind === 'move' ? [{ entity: entry.entity, to: entry.to }] : []))
}

/** The walls a request raised, in order (VTTER-372): each as the live table keeps it, but for its id. */
export function raisedBy(rules: FightRules, before: Fight, after: Fight): Omit<Wall, 'id'>[] {
  const from = Math.max(0, before.logStart + before.state.log.length - after.logStart)
  return after.state.log.slice(from).flatMap((entry) => {
    const rule = entry.kind === 'raised' ? rules.def.aims?.actions[entry.action]?.stays : undefined
    if (entry.kind !== 'raised' || !rule) return []
    return [{
      label: actionName(rules.def, entry.action), by: after.names[entry.entity] ?? entry.entity, cells: entry.cells, does: rule.does, ...(rule.only ? { only: rule.only } : {}),
      hostile: foeIn(rules.def, after)(entry.entity), ...(rule.rounds === undefined ? {} : { until: entry.round + rule.rounds }),
    }]
  })
}

/** Whether a fighter's token could move now, with the action that takes. */
export function mayMove(rules: FightRules, fight: Fight, entity: string): boolean {
  const move = moveOf(rules, fight, entity)
  return move === undefined || (!fight.pending && fight.state.turn.active === entity
    && offers(fightEngine(rules, fight), fight.state, space, entity).some((o) => o.action === move))
}

/** A fighter's token moved: the fight takes the action that is. Throws a FightError when it can't, so neither happens. */
export function moveFighter(rules: FightRules, fight: Fight, entity: string, viewer: Viewer, rng: Rng): Fight {
  const move = moveOf(rules, fight, entity)
  return move === undefined ? fight : takeOnMap(rules, fight, entity, move, 'move', viewer, rng)
}

/**
 * The GM moved a fighter's token: on the turn of a foe, or of a character of the GM's own, that is its Move while it has one (VTTER-354).
 * It is never refused, and the table isn't told: a token players can't see may have moved.
 */
export function moveByGm(rules: FightRules, fight: Fight, entity: string, viewer: Viewer, rng: Rng): Fight {
  const theirs = fight.owners[entity] === undefined || fight.owners[entity] === viewer.id
  if (!theirs || fight.state.turn.active !== entity || moveOf(rules, fight, entity) === undefined || !mayMove(rules, fight, entity)) return fight
  let moved: Fight
  try {
    moved = moveFighter(rules, fight, entity, viewer, rng)
  } catch (e) {
    if (e instanceof RuleError || e instanceof FightError) return fight
    throw e
  }
  if (fight.owners[entity] !== undefined) return moved
  const from = fight.logStart + fight.state.log.length - moved.logStart
  return { ...moved, state: { ...moved.state, log: moved.state.log.filter((entry, i) => i < from || entry.kind !== 'action') } }
}

/** The action a fighter takes by trying to unlock something on the map (VTTER-209), or undefined when it costs nothing. */
export const unlockOf = (rules: FightRules, fight: Fight, entity: string): string | undefined =>
  (fight.state.over ? undefined : turnRule(rules, fight.state, entity)?.unlock)

/** Whether a fighter could try to unlock something now, with the action that takes. */
export function mayUnlock(rules: FightRules, fight: Fight, entity: string): boolean {
  const unlock = unlockOf(rules, fight, entity)
  return !fight.pending && fight.state.turn.active === entity
    && (unlock === undefined || offers(fightEngine(rules, fight), fight.state, space, entity).some((o) => o.action === unlock))
}

/** A fighter tries to unlock something: the fight takes the action that is. Throws a FightError when it can't. */
export function unlockFighter(rules: FightRules, fight: Fight, entity: string, viewer: Viewer, rng: Rng): Fight {
  const unlock = unlockOf(rules, fight, entity)
  return unlock === undefined ? fight : takeOnMap(rules, fight, entity, unlock, 'do that', viewer, rng)
}

/** Takes an action that was asked for on the map, on the fighter's own turn. `verb` is for the refusals. */
function takeOnMap(rules: FightRules, fight: Fight, entity: string, action: string, verb: string, viewer: Viewer, rng: Rng): Fight {
  checkAllowed(fight, { do: 'act', entity, action }, viewer)
  if (fight.state.turn.active !== entity) throw new FightError(400, `You can ${verb} on your turn`)
  const engine = fightEngine(rules, fight)
  if (fight.pending || !offers(engine, fight.state, space, entity).some((o) => o.action === action)) {
    const pay = Object.keys(engine.actions[action]?.cost?.pay ?? {})
    const none = spendsOf(rules, engine, fight.state)?.find((x) => pay.includes(x.id) && x.left <= 0)
    throw new FightError(400, none ? `You have no ${none.label} left this turn` : `You can't ${verb} now`)
  }
  const { aimed: _aimed, ...rest } = fight
  const moved = pausable(engine, rest, { do: 'act', entity, action }, viewer.id, rng)
  if (moved.pending) throw new FightError(400, 'That asks something first. Take it from your actions.')
  // It was done on the map, so what the action says to do by hand is done.
  const before = fight.state.log.length
  const log = moved.state.log.filter((entry, i) => i < before || entry.kind !== 'note')
  return trimLog(afterAct(rules, { ...moved, state: { ...moved.state, log } }, { do: 'act', entity, action }, rng))
}

/** The requests that move the turn on, so what the last action was aimed at is over. */
const MOVES_ON = ['begin', 'play', 'combo', 'bonus', 'endTurn', 'skip', 'finish', 'extra', 'endRound', 'cancel']

/** Who acts on a card: its holders in play, and any follower of theirs yet to act this round. */
function cardMembers(fight: Fight, key: string): string[] | undefined {
  const hand = handOf(fight, key)
  const present = (id: string) => fight.state.entities.some((e) => e.id === id && e.inPlay)
  const holders = hand.members.filter(present)
  const followers = fight.state.entities.filter((e) => e.inPlay && holders.includes(String(e.values.leader ?? '')) && !hand.acted.includes(e.id)).map((e) => e.id)
  return followers.length ? [...holders, ...followers] : undefined
}

const trimLog = (fight: Fight): Fight => {
  const over = fight.state.log.length - FIGHT_LOG
  if (over <= 0) return fight
  return { ...fight, state: { ...fight.state, log: fight.state.log.slice(over) }, logStart: fight.logStart + over }
}

/**
 * `back`, a fight put back as it was before line `from` of its log (VTTER-337). Every line since is blank but keeps its number, and so do
 * rolls the table saw while an action waited, so a roll made now never has the number of one already shown.
 */
export function undoneFrom(now: Fight, back: Fight, from: number): Fight {
  const shown = now.pending?.kind === 'question' ? (now.pending.hand?.rolls.at(-1)?.at ?? -1) + 1 : 0
  const log = [...now.state.log, ...Array.from({ length: shown }, (): LogEntry => ({ kind: 'undone' }))]
    .map((entry, i): LogEntry => (now.logStart + i >= from ? { kind: 'undone' } : entry))
  return trimLog({ ...back, logStart: now.logStart, state: { ...back.state, log } })
}

/**
 * What a request does, in words for the GM who may take it back (VTTER-337), from the fight it was made in. `open` when everyone at the
 * table may read that too. It never names a card up a sleeve.
 */
export function requestText(rules: FightRules, fight: Fight, request: FightRequest): { text: string; open: boolean } {
  const { def } = rules
  const name = (id: string | null | undefined) => (id ? fight.names[id] ?? id : 'Someone')
  const holders = (key: string) => (fight.state.cards?.hands[key]?.members ?? []).map(name).join(', ')
  const active = name(fight.state.turn.active)
  const all = (text: string) => ({ text, open: true })
  const own = (text: string) => ({ text, open: false })
  switch (request.do) {
    case 'act': {
      const { entity, action, row, target = request.targets?.length === 1 ? request.targets[0] : undefined } = request
      const lineName = (r: string) => Object.values(fight.attacks ?? {}).flat().find((l) => l.row === r)?.name
      return all(describe(def, { kind: 'action', entity, action, ...(row === undefined ? {} : { row }), ...(target === undefined ? {} : { target }) }, name, true, () => false, new Set(), lineName)!)
    }
    case 'begin': return all(`${name(request.entity)}'s turn starts`)
    case 'bonus': return all(`${name(request.entity)}'s bonus action`)
    case 'endTurn': return all(`${active}'s turn ends`)
    case 'skip': return all(`${active} skips ${turnRule(rules, fight.state, fight.state.turn.active)?.spend.find((x) => x.value === request.property)?.label ?? label(request.property)}`)
    case 'draw': return all(`${holders(request.hand)}: cards drawn`)
    case 'play': return all(`${holders(request.hand)}: ${cardText(def, request.card)} is played`)
    case 'combo': return all(`Combo: ${request.cards.map((c) => name(c.member)).join(' + ')}`)
    case 'pass': return all(`${cardText(def, request.card)} is passed`)
    case 'hold': return own(`${holders(request.hand)}: a card is held back`)
    case 'joker': return all(`${def.labels.joker} on ${name(request.target)}`)
    case 'extra': return all(`${holders(request.hand)}: ${def.labels.extraTurn}`)
    case 'finish': return all('A card is finished')
    case 'endRound': return all(`Round ${fight.state.turn.round} ends`)
    case 'condition': return own(`${name(request.entity)}: ${label(request.condition)} ${request.on ? 'set' : 'cleared'} by hand`)
    case 'set': return own(`${def.byHand.find((b) => b.game === request.game)?.label ?? label(request.game)} set by hand`)
    case 'correct': {
      const table = fight.state.entities.find((e) => e.id === request.entity)?.table
      return own(`${name(request.entity)}: ${(table && def.correct?.[table]?.find((r) => r.value === request.property)?.label) || label(request.property)} set to ${request.value}`)
    }
    // The last yes is what sets it off, so it is that action which is taken back.
    case 'agree': return fight.pending?.kind === 'agree' ? requestText(rules, { ...fight, pending: undefined }, fight.pending.request) : own('The last action')
    default: return own('The last action')
  }
}

/**
 * Applies one request for one member. Throws a FightError (403 not theirs, 400 refused, 409 waiting) or the engine's
 * RuleError (400). Dice come from `rng`, never from the request. `field` is where the fighters this member may see stand.
 */
export function applyFight(rules: FightRules, was: Fight, request: FightRequest, viewer: Viewer, rng: Rng, field?: FightField): Fight {
  if (request.do === 'act' && was.pending?.kind === 'roll' && mayAnswer(rules, was.pending, request.action)) return answerRoll(rules, was, was.pending, request, viewer, rng, field)
  const { aimed: _aimed, ...moved } = was
  const fight: Fight = MOVES_ON.includes(request.do) ? moved : was
  const hand: Hand | undefined = 'byHand' in request && request.byHand ? { id: viewer.id, gm: viewer.gm, thrown: [], rolls: [] } : undefined
  checkAllowed(fight, request, viewer)
  if (request.do === 'act') forbid(viewer.gm || !rules.def.gmActions?.includes(request.action))
  const engine = fightEngine(rules, fight)
  const s = fight.state
  const step = (state: BattleState): Fight => trimLog({ ...fight, state })
  // A foe taken out by mistake can be put right, even when the fight ended with it.
  if (s.over && !['cancel', 'answer', 'correct', 'share'].includes(request.do)) throw new FightError(400, 'The fight is over')
  switch (request.do) {
    case 'act': {
      const sent = takeAim(rules, fight, request, field)
      const shows = showsAim(rules, fight, sent)
      const asked = whoAgrees(rules, fight, sent, viewer)
      if (asked.length) return { ...fight, pending: { kind: 'agree', request: sent, by: viewer.id, gm: viewer.gm, asked, agreed: [] } }
      const target = waitsForTarget(rules, fight, sent, viewer)
      if (target !== undefined) return { ...shows, pending: { kind: 'roll', request: sent, by: viewer.id, target } }
      return trimLog(afterAct(rules, pausable(engine, shows, sent, viewer.id, rng, [], [], hand, field?.at), sent, rng))
    }
    case 'begin': case 'draw': case 'condition': case 'set': {
      if (request.do === 'set' && !rules.def.byHand.some((b) => b.game === request.game)) throw new FightError(400, `${request.game} isn't set by hand`)
      return trimLog(pausable(engine, fight, request, viewer.id, rng, [], [], hand))
    }
    case 'correct': {
      const e = s.entities.find((x) => x.id === request.entity)
      const rule = e && rules.def.correct?.[e.table]?.find((r) => r.value === request.property)
      if (!rule) throw new FightError(400, `${request.property} isn't put right by hand here`)
      const most = highest(engine, s, e, rule)
      if (request.value < 0 || request.value > most) throw new FightError(400, `${rule.label} is a whole number from 0 to ${most}`)
      return trimLog(pausable(engine, fight, request, viewer.id, rng))
    }
    case 'answer': {
      const p = fight.pending as Extract<Pending, { kind: 'question' }>
      if (p.question.kind === 'place' && request.value !== STAY && !field?.goes?.(p.question.entity, p.question.goes, true).includes(request.value as number)) {
        throw new FightError(400, 'They can\'t be moved there: it is too far, or the way is blocked')
      }
      return goOn(rules, engine, fight, p, rng, [...p.answers, request.value], p.hand)
    }
    case 'throw': {
      const p = fight.pending as Extract<Pending, { kind: 'question' }>
      const waiting = p.hand!
      const thrown = { ...waiting, thrown: [...waiting.thrown, ...waiting.next ?? []] }
      return goOn(rules, engine, fight, p, rng, p.answers, thrown)
    }
    case 'roll': {
      const p = fight.pending as Extract<Pending, { kind: 'roll' }>
      return trimLog(afterAct(rules, pausable(engine, { ...fight, pending: undefined }, p.request, p.by, rng, [], [], hand, field?.at), p.request, rng))
    }
    case 'agree': {
      const p = fight.pending as Extract<Pending, { kind: 'agree' }>
      const { pending: _asked, ...free } = fight
      if (!request.yes) return free
      const agreed = [...p.agreed, viewer.id]
      if (agreed.length < p.asked.length) return { ...fight, pending: { ...p, agreed } }
      // Whoever asked is the one who does it, and throws their own dice for it if they do that.
      const thrower: Hand | undefined = p.request.byHand ? { id: p.by, gm: p.gm, thrown: [], rolls: [] } : undefined
      return trimLog(afterAct(rules, pausable(engine, showsAim(rules, free, p.request), p.request, p.by, rng, [], [], thrower, field?.at), p.request, rng))
    }
    case 'cancel': {
      if (startsAlone(rules, fight.pending)) throw new FightError(400, 'That turn has started')
      const { pending: dropped, ...rest } = fight
      return dropped?.kind === 'question' && dropped.after ? { ...rest, pending: dropped.after } : rest
    }
    case 'share': {
      const isFoe = (id: string) => s.entities.find((e) => e.id === id)?.table === rules.def.foes.table
      const log = [...s.log]
      for (const n of request.rolls) {
        const entry = log[n - fight.logStart]
        if (entry?.kind !== 'roll' || !gmOnlyRoll(entry, isFoe)) throw new FightError(400, 'That roll can\'t be shown')
        log[n - fight.logStart] = { ...entry, shared: true }
      }
      return step({ ...s, log })
    }
    case 'play': return step(playCard(engine, s, space, { hand: request.hand, card: request.card, members: cardMembers(fight, request.hand) }))
    case 'combo': return step(playCombo(engine, s, space, { cards: request.cards }))
    case 'bonus': return step(beginBonus(engine, s, space, request.entity))
    case 'endTurn': return step(endsTurn(rules, engine, s, rng))
    case 'skip': {
      const spend = spendsOf(rules, engine, s)?.find((x) => x.id === request.property)
      if (!spend) throw new FightError(400, 'A turn has no such thing to skip here')
      if (spend.left <= 0) throw new FightError(400, `${spend.label} is already spent`)
      const { state, pending } = setValue(engine, s, space, s.turn.active, request.property, 0, rng)
      if (pending) throw new FightError(400, `${spend.label} can't be skipped now`)
      return step(turnIsSpent(rules, engine, state) ? endsTurn(rules, engine, state, rng) : state)
    }
    case 'finish': return step(finishCard(engine, s, space))
    case 'hold': return step(holdCard(engine, s, space, request.hand, request.card, request.replace))
    case 'pass': return step(passCard(engine, s, space, request.hand, request.card, request.to))
    case 'joker': return step(playJoker(engine, s, space, request.hand, request.target, rng))
    case 'extra': return step(extraTurn(engine, s, space, request.hand))
    case 'endRound': return step(endRound(engine, s, space, rng))
  }
}

// --- What a fight does by itself (VTTER-360) ---

/** Whether a player may have their hands drawn for them here. */
export const drawsByChoice = (rules: FightRules) => Object.values(rules.def.byItself?.draws ?? {}).includes('choice')

/** The fight with whatever nobody can act on any more put away: the turn of someone out of play, and a card whose turns are all taken. */
function cleared(rules: FightRules, engine: Engine, s: BattleState, rng: Rng): BattleState {
  const alive = (id: string) => s.entities.some((e) => e.id === id && e.inPlay)
  const play = s.cards?.plays.at(-1)
  if (!play || s.over) return s
  if (s.turn.active !== null) return alive(s.turn.active) ? s : endMember(engine, s, space, rng)
  const { members } = s.cards!.hands[play.hand]!
  // A bonus action nobody is left to take keeps nothing waiting.
  if (![...members, ...play.waiting].some(alive)) return finishCard(engine, s, space)
  return turnRule(rules, s, members[0] ?? null) ? putAway(engine, s) : s
}

/** Whether what waits is the start of a turn that starts by itself: called off, it would only start again. */
const startsAlone = (rules: FightRules, p: Pending | undefined) => !!rules.def.byItself?.turns && p?.kind === 'question' && p.request.do === 'begin'

/** Whose turn on the card in play comes next with nothing to choose, or undefined: with several still to act, the table says who goes first. */
function nextUp(s: BattleState): string | undefined {
  const play = s.cards?.plays.at(-1)
  if (!play || s.over || s.turn.active !== null) return undefined
  const due = play.waiting.filter((id) => s.entities.some((e) => e.id === id && e.inPlay))
  return inARow(s, play) ?? (due.length === 1 ? due[0] : undefined)
}

/** Whoever throws their own dice in this request (VTTER-301), so that a turn of theirs it starts waits for those too. */
export function throwerOf(fight: Fight | undefined, request: { do: string; byHand?: true }, viewer: Viewer): Viewer | undefined {
  if (request.byHand) return viewer
  const p = fight?.pending
  return request.do === 'throw' && p?.kind === 'question' && p.hand ? { id: p.hand.id, gm: p.hand.gm } : undefined
}

/**
 * The fight gone on as far as it goes with nobody asking, by the GameSet's `byItself`: hands drawn that draw by themselves, the
 * turn of whoever is next on the card in play started, and a spent round ended. `auto` are the members who have theirs drawn for
 * them, and `thrower` throws their own dice. The same fight comes back when there is nothing to do.
 * It stops for whatever waits on someone, and for a further turn that can still be bought.
 */
export function runOn(rules: FightRules, fight: Fight, auto: readonly string[], rng: Rng, thrower?: Viewer): Fight {
  const alone = rules.def.byItself
  if (!alone) return fight
  let now = alone.end ? settled(fight) : fight
  const engine = fightEngine(rules, now)
  const to = (state: BattleState) => { now = { ...now, state } }
  const drawn = () => {
    for (const hand of toDraw(engine, now.state, space)) {
      const how = alone.draws?.[hand.side]
      const holder = hand.members.find((id) => now.state.entities.some((e) => e.id === id && e.inPlay))!
      if (how === 'always' || (how === 'choice' && auto.includes(now.owners[holder] ?? ''))) to(drawByHand(engine, now.state, space, hand.key, rng).state)
    }
  }
  if (now.state.over || now.pending || !now.state.cards) return now
  const clear = () => {
    if (alone.rounds) for (let s = cleared(rules, engine, now.state, rng); s !== now.state; s = cleared(rules, engine, now.state, rng)) to(s)
  }
  clear()
  // Whoever falls as their turn starts leaves it to the next.
  for (let id = alone.turns ? nextUp(now.state) : undefined; id !== undefined; id = nextUp(now.state)) {
    const owner = now.owners[id]
    const throws = thrower && (owner === undefined ? thrower.gm : owner === thrower.id)
    now = pausable(engine, now, { do: 'begin', entity: id }, owner ?? '', rng, [], [], throws ? { ...thrower, thrown: [], rolls: [] } : undefined)
    if (now.pending) return trimLog(now)
    clear()
  }
  drawn()
  // Once a change at most: a round in which nobody holds a card would never stop.
  if (alone.rounds && !now.state.over && roundSpent(engine, now.state, space)
    && !Object.keys(now.state.cards!.hands).some((key) => can(() => extraTurn(engine, now.state, space, key)))) {
    to(endRound(engine, now.state, space, rng))
    if (!now.state.over) drawn()
  }
  return trimLog(now)
}

/** The most a value can be put right to: its maximum, or what its row starts with where that is more (a pack counted as one). */
const highest = (engine: Engine, s: BattleState, e: Entity, rule: { value: string; of: string }) =>
  Math.max(Number(read(engine, s, space, e.id, rule.of)), Number(rowOf(engine, e.table, e.row)?.[rule.value] ?? 0))

// --- What each member sees ---

type RollEntry = Extract<LogEntry, { kind: 'roll' }>
/** Whether only the GM sees this roll's dice: a foe's, or one the rules have the GM make, until the GM shows it. */
const gmOnlyRoll = (r: RollEntry, isFoe: (id: string) => boolean) => !r.shared && (r.by === 'gm' || isFoe(r.entity))

/** The most rolls a view holds: enough for everything one request rolls. */
const VIEW_ROLLS = 40
/** The most cards a view holds: the table log keeps the rest. */
const VIEW_CARDS = 10

/** The words a fight's cards are written with. */
const wordsOf = (def: CombatDef, fight: Fight): CardWords => ({
  labels: def.labels, name: (id) => fight.names[id] ?? id, label, actionName: (id) => actionName(def, id),
  lineName: (row) => Object.values(fight.attacks ?? {}).flat().find((l) => l.row === row)?.name,
})

const foeIn = (def: CombatDef, fight: Fight) => (id: string) => fight.state.entities.find((e) => e.id === id)?.table === def.foes.table

/** From now on, everyone may read the numbers to meet in what `after` logged since `before` (VTTER-333). */
export function openTargets(before: Fight | undefined, after: Fight): Fight {
  const from = before ? before.logStart + before.state.log.length - after.logStart : 0
  const log = after.state.log.map((entry, i) => (i >= from && (entry.kind === 'roll' || entry.kind === 'note') ? { ...entry, open: true as const } : entry))
  return { ...after, state: { ...after.state, log } }
}

/**
 * What the table log gets from a change (VTTER-333): lines any player may read, and a card for each roll in place of its own
 * lines. `forGm` are the cards of rolls that only the GM sees. A roll the GM shows the table becomes a card there then.
 */
export function fightNews(rules: FightRules, before: Fight | undefined, after: Fight, shared: number[] = []): { lines: (string | FightCard['card'])[]; forGm: FightCard['card'][] } {
  const { def } = rules
  const isFoe = foeIn(def, after)
  const words = wordsOf(def, after)
  if (shared.length) {
    const at = new Set(shared.map((n) => n - after.logStart))
    return { lines: rollCards(after.state.log, words, (r) => !gmOnlyRoll(r, isFoe)).filter((c) => c.rolls.some((n) => at.has(n))).map((c) => c.card), forGm: [] }
  }
  const from = Math.max(0, before ? before.logStart + before.state.log.length - after.logStart : 0)
  const log = after.state.log.slice(from)
  const cards = rollCards(log, words, (r) => !gmOnlyRoll(r, isFoe))
  const inCard = new Set(cards.flatMap((c) => c.from))
  const told = toldOf(def)
  const lines = log.flatMap((entry, i): (string | FightCard['card'])[] => {
    const card = cards.find((c) => c.rolls[0] === i)
    if (card) return [card.card]
    const text = inCard.has(i) ? null : describe(def, entry, words.name, false, isFoe, told, words.lineName)
    return text ? [text] : []
  })
  return { lines, forGm: rollCards(log, words, (r) => gmOnlyRoll(r, isFoe)).map((c) => c.card) }
}

/** A roll whose dice this member may see (VTTER-234). The result is fixed here; a page only shows dice landing on it. */
export interface RollView {
  /** Its line in the log. */
  n: number
  /** Who rolled. */
  who: string
  /** What for, when the rules name it. */
  label: string
  sides: number
  /** Each die's face, the roll it came in (0, or more for one rolled again), in the order rolled. */
  dice: { face: number; wave: number }[]
  /** The GameSet's look for these dice, by its key in `labels.dice`. */
  look?: string
  total: number
  /** True for the GM while no player sees it. */
  secret?: true
}

/** Something this member can do now. */
export interface ActionView {
  entity: string; action: string; label: string; row?: string
  /** Who it may be aimed at. For an area, everyone it could catch wherever it goes. */
  targets: string[] | null
  many: boolean; anyTime: boolean
  /** What it costs, in the GameSet's words, such as "Action, 1 Ember". Absent when it costs nothing. */
  cost?: string
  /** Which of the turn's spends it uses (VTTER-311), by the ids in `turn`. */
  spends?: string[]
  /** An any-time action that only counts during this turn, which stays open for it (VTTER-310). */
  now?: true
  /** What it does, in a line, when the GameSet says. */
  about?: string
  /** Which of the turn's `groups` lists it (VTTER-354). */
  group?: string
  /** The app only says what it does: the table applies it. */
  byTable?: true
  /** With a map up (VTTER-240): how far it goes, by the GameSet's name for it, or null when the app can't tell. */
  rangeName?: string | null
  /** Who is too far away, and why. */
  far?: { id: string; why: string }[]
  /** Who may be too far or not: the app can't tell. */
  unsure?: string[]
  /** An area, for an action whose user has a token on the map, and the id of the band it reaches when the app can tell. */
  area?: Shape & { reach?: string }
}

/** Something whoever acts can't do now, and why (VTTER-354). */
export type BlockedView = Pick<ActionView, 'entity' | 'action' | 'label' | 'row' | 'cost' | 'spends' | 'about' | 'group' | 'byTable'> & { why: string }

export interface FightView {
  round: number
  over: { winner: string | null; text: string } | null
  /** The Side a player is on: the first of the GameSet's two. */
  sides: [string, string]
  entities: {
    id: string; name: string; side: string; inPlay: boolean; mine: boolean; active: boolean
    conditions: string[]
    values: { label: string; text: string }[]
  }[]
  /** `members`: whose hand it is (VTTER-264), absent from an API older than this. A sleeved card is null for everyone but its holder. */
  hands: { key: string; side: string; members?: string[]; names: string; mine: boolean; drawn: boolean; cards: (string | null)[]; sleeved: (string | null)[]; jokers: number }[]
  /** The card being played, and those it interrupted beneath it. */
  playing: { hand: string; card: string | null; names: string; combo?: string; waiting: string[]; bonus: boolean }[]
  active: string | null
  /** What the turn under way has to spend, for whoever may take it (VTTER-310). Null in a game whose turns end by hand, absent from an API older than this. */
  turn?: {
    entity: string; spends: SpendView[]
    /** The headings that what it can do is listed under, in order (VTTER-354). */
    groups?: string[]
    /** The action a player's token takes by moving on the map (VTTER-307). */
    move?: string
    /** Any-time actions to show beside what a target can be hit with: whether each is on, and whether it can be put on now. */
    beside?: { label: string; options: { action: string; label: string; is: string; on: boolean; can: boolean }[] }
  } | null
  /** The turns left in the round, and who has still to draw (VTTER-262). A sleeved card is never among them. */
  order: TurnOrder
  /** Who the last action was aimed at (VTTER-240): the map draws a line to each this member sees a token of. */
  aimed?: { entity: string; targets: string[] }
  /** The size of the stage map, for working out an area on it. Absent with no map up, or in a game that measures no ranges. */
  grid?: { width: number; height: number }
  /** Entity → its token on the stage map, for those this member may see. Absent with no map up. */
  tokens?: Record<string, string>
  /** What this member can do now. */
  can: {
    draw: string[]
    play: { hand: string; card: string; sleeved: boolean }[]
    combos: { cards: [ComboCard, ComboCard]; text: string }[]
    begin: string[]
    bonus: string[]
    endTurn: boolean
    /** Whoever acts may end their turn now, whatever it has left (VTTER-374). Absent from an API older than this. */
    stop?: boolean
    finish: boolean
    extra: { hand: string; text: string }[]
    endRound: boolean
    actions: ActionView[]
    /** What whoever acts can't do now with what the turn has left (VTTER-354). Absent from an API older than this. */
    blocked?: BlockedView[]
    pass: { hand: string; card: string; to: string[] }[]
    hold: { hand: string; card: string }[]
    joker: { hand: string; targets: string[] }[]
  }
  /** A question or a roll waiting on this member, or who it waits on. */
  waiting:
    | { kind: 'question'; entity: string; label: string; options?: string[]; min?: number; max?: number; cancel: boolean }
    | { kind: 'roll'; label: string; text: string; cancel: boolean }
    /** What someone asks of everyone (VTTER-374), with the words of the two answers. */
    | { kind: 'agree'; text: string; yes: string; no: string; cancel: boolean }
    /** Where a token goes (VTTER-359): `who` is moved to one of `hexes`, or stays. */
    | { kind: 'place'; entity: string; who: string; hexes: number[]; cancel: boolean }
    /** Your dice to throw by hand, with the GameSet's look for them. */
    | { kind: 'throw'; entity: string; label: string; dice: { sides: number; count: number; look?: string }[]; cancel: boolean }
    /** `roll`: the GM may throw the dice for whoever it waits on. */
    | { kind: 'other'; text: string; cancel: boolean; roll?: true }
    | null
  /** `setting`: the choice made before the fight it says, by its id. */
  game: { label: string; value: string; setting?: string }[]
  /** Only the GM: values to set by hand, and conditions. */
  byHand: { game: string; label: string; value: boolean | string | number | null }[]
  conditions: string[]
  /** Only the GM: values of an Entity to put right by hand, in play or out of it. */
  correct: { entity: string; property: string; label: string; value: number; max: number }[]
  /** The attacks on your own characters' sheets, which one is in hand and which can be picked up now. */
  attacks: (AttackLine & { entity: string; action: string; inHand: boolean; can: boolean; /** The action that attacks with the one in hand, when the GameSet names it. */ strike?: string })[]
  log: { n: number; text: string }[]
  /** The newest rolls whose dice you may see, oldest first. */
  rolls: RollView[]
  /** How the newest of them came out (VTTER-333), each with the `n` of the rolls it is made of. Absent from an API older than this. */
  cards?: (RollCardView & { rolls: number[] })[]
  /** How many cards each sleeve holds, none in a game without sleeves. */
  sleeves: number
  labels: CombatDef['labels']
}

const label = (id: string) => (id.charAt(0).toUpperCase() + id.slice(1)).replace(/-/g, ' ')

/** What an action is called: the GameSet's own name for it, or its id read as words. */
const actionName = (def: CombatDef, id: string) => def.labels.actions?.[id]?.name ?? label(id)

/** A card as people read it: its rank and suit's mark, or a joker. */
export function cardText(def: CombatDef, card: string | null): string {
  if (card === null) return def.labels.extraTurn
  if (isJoker(card)) return def.labels.joker
  const [rank, suit] = card.split(':')
  return `${rank}${def.labels.suits[suit!] ?? ` ${suit}`}`
}

/** Tries a step on a copy, to say whether it can be taken now. */
function can(work: () => unknown): boolean {
  try {
    work()
    return true
  } catch (e) {
    if (e instanceof RuleError || e instanceof FightError) return false
    throw e
  }
}

const noDice: Rng = () => 0.5

/**
 * The fight as one member may see it, built field by field. Nobody but its holder gets the face of a sleeved card, not even
 * the GM of a player's (VTTER-264). A player never gets a foe's hand unless the GameSet has that Side play open (VTTER-360), a foe's
 * values the GameSet marks GM only, a roll's target number or margin, a note on a foe, or anyone else's question. `field` is
 * where the fighters this member may see stand, and `tokens` which token each of them is: absent with no map up.
 */
export function fightView(rules: FightRules, fight: Fight, viewer: Viewer, field?: FightField, tokens?: Record<string, string>): FightView {
  const { def } = rules
  const engine = fightEngine(rules, fight)
  const s = fight.state
  const name = (id: string) => fight.names[id] ?? id
  const names = (ids: string[]) => ids.map(name).join(', ')
  const mine = (id: string) => controls(fight, viewer, id)
  const isFoe = (id: string) => s.entities.find((e) => e.id === id)?.table === def.foes.table
  const present = (id: string) => s.entities.some((e) => e.id === id && e.inPlay)
  const seen = viewer.gm ? 'all' : def.sides[0]
  const cards = s.cards!
  const view = cardView(engine, s, seen)
  const busy = fight.pending !== undefined || s.over !== null
  const play = cards.plays.at(-1)
  const spends = s.over || s.turn.active === null || !mine(s.turn.active) ? undefined : spendsOf(rules, engine, s)
  const moves = s.turn.active === null ? undefined : moveOf(rules, fight, s.turn.active)

  // What a character of theirs found out (VTTER-359). The GM has the numbers it comes from. With a map up, nothing is told of a fighter
  // whose token this member can't see, nor of one that has none: the two read the same, so neither gives the other away.
  const found = (e: Entity, condition: string) => !viewer.gm && e.inPlay && (!tokens || tokens[e.id] !== undefined)
    && s.entities.some((x) => x.inPlay && fight.owners[x.id] === viewer.id && x.conditions.some((c) => c.name === condition))
  const own = (e: Entity, property: string) => read(engine, s, space, e.id, property)
  const tells = (e: Entity, r: ShowRule) => (r.knows === undefined ? viewer.gm || !r.gmOnly || (r.once !== undefined && own(e, r.once) === true) : found(e, r.knows))
    && (r.has === undefined || !!own(e, r.has)) && (!r.when || holds(engine, s, r.when))
  const shown = (e: Entity) => (def.show[e.table] ?? []).filter((r) => tells(e, r)).map((r) => {
    const v = read(engine, s, space, e.id, r.value)
    let text: string
    if (r.column !== undefined) text = (Array.isArray(v) ? v : []).map((x) => label(String((x as RowValues)[r.column!]))).join(', ') || '—'
    else text = r.of !== undefined ? `${String(v)} / ${String(read(engine, s, space, e.id, r.of))}` : String(v)
    return { label: r.label, text }
  })

  const entities = s.entities.map((e) => ({
    id: e.id, name: name(e.id), side: String(e.values.side), inPlay: e.inPlay, mine: mine(e.id), active: s.turn.active === e.id,
    conditions: e.conditions.map((c) => label(c.name)), values: shown(e),
  }))

  const hands = view.hands.map((h) => ({
    key: h.key, side: h.side, members: h.members, names: names(h.members), mine: h.members.some(mine), drawn: h.drawn, cards: h.cards,
    sleeved: h.sleeved.map((card) => (ownsSleeve(fight, viewer, h.key) ? card : null)),
    jokers: viewer.gm || h.side === def.sides[0] || engine.cards?.openSides?.includes(h.side) ? cards.hands[h.key]!.jokers : 0,
  }))

  const playing = cards.plays.map((p) => ({
    hand: p.hand, card: p.card, names: names(p.combo?.members ?? cards.hands[p.hand]?.members ?? []),
    ...(p.combo ? { combo: p.combo.cards.map((c) => cardText(def, c)).join(' + ') } : {}),
    waiting: p.waiting.filter(present), bonus: p.bonus,
  }))

  const myHands = Object.values(cards.hands).filter((h) => h.members.some(mine) && h.members.some(present))
  const canView: FightView['can'] = {
    draw: [], play: [], combos: [], begin: [], bonus: [], endTurn: false, finish: false, extra: [], endRound: false,
    actions: [], pass: [], hold: [], joker: [],
  }
  canView.actions = answersIn(rules, engine, fight, viewer, field)
  if (!busy) {
    canView.draw = myHands.filter((h) => !h.drawn).map((h) => h.key)
    // During a turn too: a card up a sleeve gets in between its actions.
    canView.play = playable(engine, s, space).filter((p) => myHands.some((h) => h.key === p.hand) && (!p.sleeved || ownsSleeve(fight, viewer, p.hand)))
    canView.combos = pairs(engine, s, space, seen).filter((p) => p.playable && p.cards.every((c) => !c.sleeved || ownsSleeve(fight, viewer, c.hand))).flatMap((p) => {
      const [a, b] = p.cards
      const first = a.members.find(mine) ?? (viewer.gm ? a.members[0] : undefined)
      const partner = b.members.find((m) => m !== first) ?? b.members[0]
      if (first === undefined || partner === undefined) return []
      const combo: [ComboCard, ComboCard] = [{ hand: a.hand, card: a.card, member: first }, { hand: b.hand, card: b.card, member: partner }]
      return [{ cards: combo, text: `${cardText(def, a.card)} ${name(first)} + ${cardText(def, b.card)} ${name(partner)}` }]
    })
    if (!s.turn.active) {
      if (play) {
        canView.begin = play.waiting.filter((id) => present(id) && mine(id) && (inARow(s, play) ?? id) === id)
        if (play.bonus) canView.bonus = cards.hands[play.hand]!.members.filter((id) => present(id) && mine(id))
        canView.finish = can(() => checkAllowed(fight, { do: 'finish' }, viewer)) && can(() => finishCard(engine, s, space))
      }
      canView.extra = myHands.filter((h) => can(() => extraTurn(engine, s, space, h.key))).map((h) => {
        const rule = engine.cards?.hands?.find((r) => r.extraTurn)?.extraTurn
        const cost = rule && (def.table.find((t) => t.game === rule.property)?.live ?? Object.entries(def.pot ?? {}).find(([, p]) => p === rule.property)?.[0] ?? rule.property)
        return { hand: h.key, text: rule ? `${def.labels.extraTurn} (${rule.cost} ${label(cost!)})` : def.labels.extraTurn }
      })
      canView.endRound = viewer.gm && can(() => endRound(engine, s, space, noDice))
    }
    // Where turns end by themselves, only one with nothing to spend is passed by hand.
    canView.endTurn = s.turn.active !== null && mine(s.turn.active) && !waitsOn(spends ?? [])
    canView.stop = s.turn.active !== null && mine(s.turn.active)
    for (const e of s.entities) {
      if (!e.inPlay || !mine(e.id)) continue
      for (const o of offers(engine, s, space, e.id)) {
        const action = engine.actions[o.action]!
        const anyTime = action.timing === 'any-time'
        if (!anyTime && s.turn.active !== e.id) continue
        if (!viewer.gm && def.gmActions?.includes(o.action)) continue
        // With a map up, unlocking is done where the thing stands.
        if (field && turnRule(rules, s, e.id)?.unlock === o.action) continue
        canView.actions.push({
          entity: e.id, action: o.action, label: actionName(def, o.action), ...(o.row !== undefined ? { row: o.row } : {}),
          many: action.many !== undefined, anyTime, ...costView(def, engine, s, e, o), ...aimView(rules, engine, s, field, e.id, o),
        })
      }
    }
    if (spends) canView.blocked = blockedIn(rules, engine, s, s.turn.active!).filter(({ action }) =>
      (viewer.gm || !def.gmActions?.includes(action)) && action !== def.characters.attacks?.action && !(field && turnRule(rules, s, s.turn.active)?.unlock === action))
    for (const h of myHands) {
      const full = h.sleeved.length >= (engine.cards?.sleeves ?? 0)
      for (const card of h.cards) {
        // Swapping it would name the card that is up there.
        if ((!full || ownsSleeve(fight, viewer, h.key)) && can(() => holdCard(engine, s, space, h.key, card, full ? h.sleeved[0] : undefined))) canView.hold.push({ hand: h.key, card })
        if (mayPass(engine, h.side)) {
          const to = Object.values(cards.hands).filter((t) => t.key !== h.key && t.side === h.side && t.drawn && t.members.some(present)).map((t) => t.key)
            .filter((to) => can(() => passCard(engine, s, space, h.key, card, to)))
          if (to.length) canView.pass.push({ hand: h.key, card, to })
        }
      }
      if (h.jokers > 0) canView.joker.push({ hand: h.key, targets: s.entities.filter((e) => e.inPlay).map((e) => e.id) })
    }
  }

  // Picking what to hold is shown with the attacks themselves, not among the actions.
  const pick = def.characters.attacks
  const picks = canView.actions.filter((a) => a.action === pick?.action)
  if (pick) canView.actions = canView.actions.filter((a) => a.action !== pick.action)
  const attacks = !pick ? [] : s.entities.filter((e) => e.inPlay && mine(e.id)).flatMap((e) => {
    const held = read(engine, s, space, e.id, pick.held)
    return (fight.attacks?.[e.id] ?? []).map((l) => ({
      entity: e.id, row: l.row, name: l.name, hit: l.hit, deals: l.deals, warnings: l.warnings, action: pick.action,
      inHand: held === l.row, can: picks.some((a) => a.entity === e.id && a.row === l.row),
      ...(def.practice ? { strike: def.practice.action } : {}),
    }))
  })

  let waiting: FightView['waiting'] = null
  const p = fight.pending
  if (p) {
    const cancel = (viewer.gm || p.by === viewer.id) && !hasThrown(p) && !startsAlone(rules, p)
    if (p.kind === 'question' && p.question.kind === 'throw') {
      const { entity, dice } = p.question
      if (p.hand?.id === viewer.id) {
        waiting = {
          kind: 'throw', entity: name(entity), label: dice.check === undefined ? '' : label(dice.check), cancel,
          dice: (p.hand.next ?? []).map(({ sides, count, look }) => ({ sides, count, ...(look !== undefined ? { look } : {}) })),
        }
      } else {
        waiting = { kind: 'other', text: p.hand?.gm ? 'Waiting for the GM to roll' : `Waiting for ${name(entity)} to roll`, cancel, ...(viewer.gm ? { roll: true as const } : {}) }
      }
    } else if (p.kind === 'question' && p.question.kind === 'place' && mine(p.question.by)) {
      const { entity, goes } = p.question
      waiting = { kind: 'place', entity: name(entity), who: entity, hexes: field?.goes?.(entity, goes, false) ?? [], cancel }
    } else if (p.kind === 'question' && mine(askedOf(p.question)) && (viewer.gm || !isFoe(askedOf(p.question)))) {
      const q = p.question
      waiting = {
        kind: 'question', entity: name(q.entity), label: label('as' in q ? q.as : 'choose'), cancel,
        ...(q.kind === 'option' ? { options: q.options } : {}), ...(q.kind === 'number' ? { min: q.min, max: q.max } : {}),
      }
    } else if (p.kind === 'roll' && mine(p.target) && fight.owners[p.target] === viewer.id) {
      waiting = { kind: 'roll', label: def.targetRolls?.label ?? 'Roll', text: `${name(p.request.entity)}: ${actionName(def, p.request.action)} → ${name(p.target)}`, cancel }
    } else if (p.kind === 'agree') {
      const words = def.agree![p.request.action]!
      const theirs = (id: string) => s.entities.find((e) => fight.owners[e.id] === id && e.values.leader === '') ?? s.entities.find((e) => fight.owners[e.id] === id)
      const left = p.asked.filter((id) => !p.agreed.includes(id))
      waiting = left.includes(viewer.id)
        ? {
          kind: 'agree', cancel, yes: words.yes, no: words.no,
          text: words.ask.replaceAll('{who}', () => name(p.request.entity)).replaceAll('{target}', () => name(p.request.target ?? '')),
        }
        // By their characters' names: a member's id is never sent.
        : { kind: 'other', text: `${actionName(def, p.request.action)}: waiting for ${left.map((id) => name(theirs(id)?.id ?? '')).join(', ')} to agree`, cancel }
    } else {
      const who = p.kind === 'roll' ? p.target : askedOf(p.question)
      waiting = { kind: 'other', text: `Waiting for ${isFoe(who) && !viewer.gm ? 'the GM' : name(who)}`, cancel }
    }
  }

  const extra = spends && turnRule(rules, s, s.turn.active)?.beside
  const groups = spends && turnRule(rules, s, s.turn.active)?.groups?.map((g) => g.label)
  const beside = extra && {
    label: extra.label,
    options: extra.options.map((o) => ({
      action: o.action, label: o.label, is: o.is, on: read(engine, s, space, s.turn.active!, extra.value) === o.is,
      can: canView.actions.some((a) => a.entity === s.turn.active && a.action === o.action),
    })),
  }

  const told = toldOf(def)
  const lineName = (row: string) => Object.values(fight.attacks ?? {}).flat().find((l) => l.row === row)?.name
  const gameValue = (g: string) => (Object.hasOwn(s.game, g) ? s.game[g]! : (gameDecl(engine, g)?.default ?? null) as Value)
  const game = [
    ...def.table.map((t) => ({ label: label(t.live), value: String(gameValue(t.game)) })),
    ...def.setup.map((x) => ({ setting: x.game, label: x.label, value: x.options[String(gameValue(x.game))] ?? String(gameValue(x.game)) })),
  ]

  const rollView = (entry: LogEntry, n: number): RollView[] => {
    if (entry.kind !== 'roll' || entry.sides === undefined) return []
    const secret = gmOnlyRoll(entry, isFoe)
    if (secret && !viewer.gm) return []
    return [{
      n, who: entry.by === 'gm' ? 'The GM' : name(entry.entity), label: entry.check !== undefined ? label(entry.check) : '', sides: entry.sides,
      dice: entry.dice.map((face, d) => ({ face, wave: entry.waves?.[d] ?? 0 })), ...(entry.look !== undefined ? { look: entry.look } : {}),
      // One still being thrown can be shown once the request is done.
      total: entry.total, ...(secret && n < fight.logStart + s.log.length ? { secret: true as const } : {}),
    }]
  }

  return {
    round: s.turn.round,
    over: s.over ? { winner: s.over.winner, text: s.over.winner ? def.labels.won[s.over.winner] ?? label(s.over.winner) : 'Nobody is left standing' } : null,
    sides: def.sides,
    entities, hands, playing, ...(fight.aimed ? { aimed: { entity: fight.aimed.entity, targets: [...fight.aimed.targets] } } : {}),
    ...(field ? { grid: { width: field.grid.width, height: field.grid.height } } : {}), active: s.turn.active,
    turn: spends ? { entity: s.turn.active!, spends, ...(groups ? { groups } : {}), ...(moves === undefined ? {} : { move: moves }), ...(beside ? { beside } : {}) } : null, order: turnOrder(engine, s, space, seen), can: canView, waiting, game,
    byHand: viewer.gm ? def.byHand.map((b) => ({ game: b.game, label: b.label, value: gameValue(b.game) as boolean | string | number | null })) : [],
    conditions: viewer.gm ? Object.keys(engine.conditions).sort() : [],
    correct: !viewer.gm ? [] : s.entities.flatMap((e) => (def.correct?.[e.table] ?? []).filter((r) => r.has === undefined || !!own(e, r.has)).map((r) => ({
      entity: e.id, property: r.value, label: r.label, value: Number(read(engine, s, space, e.id, r.value)), max: highest(engine, s, e, r),
    }))),
    attacks,
    log: s.log.flatMap((entry, i) => {
      const text = describe(def, entry, name, viewer.gm, isFoe, told, lineName)
      return text ? [{ n: fight.logStart + i, text }] : []
    }),
    rolls: [
      ...s.log.flatMap((entry, i) => rollView(entry, fight.logStart + i)),
      // Dice thrown by hand land as they are thrown, before the rest of what they are for is known. They keep these numbers.
      ...(p?.kind === 'question' ? p.hand?.rolls ?? [] : []).flatMap(({ at, entry }) => rollView(entry, fight.logStart + s.log.length + at)),
    ].slice(-VIEW_ROLLS),
    cards: rollCards(s.log, wordsOf(def, fight), (r) => viewer.gm || !gmOnlyRoll(r, isFoe)).slice(-VIEW_CARDS)
      .map(({ card, rolls }) => ({ ...rollCardView(card, viewer.gm), rolls: rolls.map((i) => fight.logStart + i) })),
    sleeves: engine.cards?.sleeves ?? 0,
    labels: def.labels,
  }
}

/** What a player's log tells of a change: only the values the GameSet shows or the live table follows. */
const toldOf = (def: CombatDef) => new Set([
  ...Object.values(def.show).flat().filter((r) => !r.gmOnly).map((r) => r.value),
  ...def.mirror.flatMap((m) => [m.value, ...Object.values(m.colours ?? {}), m.apart].filter((v): v is string => v !== undefined)),
])

/** What an action costs and does, in words. */
function costView(def: CombatDef, engine: Engine, s: BattleState, e: Entity, o: Pick<Offer, 'action' | 'row'>): Pick<ActionView, 'cost' | 'spends' | 'about' | 'now' | 'group' | 'byTable'> {
  const pays = costs(engine, s, space, e.id, o)
  const { spend = [], also = [], waitFor = [], groups = [] } = def.turns?.[e.table] ?? {}
  const named = (id: string) => [...spend, ...also].find((x) => x.value === id)?.label
  const said = def.labels.actions?.[o.action]
  const cost = [...pays.map(([id, n]) => { const own = named(id); return own === undefined ? `${n} ${valueLabel(def, e.table, id)}` : n === 1 ? own : `${n} × ${own}` }), ...(said?.cost ? [said.cost] : [])].join(', ')
  const spends = pays.map(([id]) => id).filter((id) => spend.some((x) => x.value === id))
  const action = engine.actions[o.action]!
  // Only what always holds: a note with a condition or a number in it is what a roll came to.
  const note = said?.about ?? action.steps?.find((x) => x.do === 'note' && x.when === undefined && typeof x.text === 'string' && !x.text.includes('{'))?.text
  const group = action.timing === 'any-time' ? undefined : groups.find((g) => (g.from === undefined || g.from === sourceOf(action)) && (g.trait === undefined || action.traits?.includes(g.trait)))?.label
  const byTable = !action.effect && !action.many && !!action.steps?.length && action.steps.every((x) => x.do === 'note')
  return {
    ...(cost ? { cost } : {}), ...(spends.length ? { spends } : {}), ...(typeof note === 'string' ? { about: note } : {}),
    ...(group === undefined ? {} : { group }), ...(byTable ? { byTable: true as const } : {}),
    ...(waitFor.includes(o.action) && s.turn.active === e.id ? { now: true as const } : {}),
  }
}

/** What a value is called where a fight shows it. */
const valueLabel = (def: CombatDef, table: string, id: string) => def.show[table]?.find((x) => x.value === id)?.label ?? label(id)

/** What kind of thing gives an action: its name for what everyone has, or the kind of a named one. */
const sourceOf = ({ grantedBy }: { grantedBy?: unknown }): string | undefined =>
  (typeof grantedBy === 'string' ? grantedBy : Object.keys((grantedBy ?? {}) as object)[0])

/**
 * What whoever acts can't do now with what the turn has left, each with why. The GameSet's `needs` say what may be told and how, so
 * nothing about a foe is given away that its author didn't write.
 */
function blockedIn(rules: FightRules, engine: Engine, s: BattleState, entity: string): BlockedView[] {
  const { def } = rules
  const e = s.entities.find((x) => x.id === entity)!
  const rule = turnRule(rules, s, entity)
  const spent = (r: Refusal) => r.short.some((x) => rule?.spend.some((p) => p.value === x.property))
  return refusals(engine, s, space, entity, rule?.needs ?? []).filter((r) => !spent(r)).flatMap((r) => {
    const view = costView(def, engine, s, e, r)
    if (!view.spends) return []
    return [{ entity, action: r.action, label: actionName(def, r.action), ...(r.row !== undefined ? { row: r.row } : {}), ...view, why: whyOf(def, e.table, r) }]
  })
}

/** What to say of an action that can't be taken: the GameSet's reason, or that it is used up, or what it costs. */
function whyOf(def: CombatDef, table: string, r: Refusal): string {
  const [short] = r.short
  if (r.why[0] !== undefined) return r.why[0]
  if (r.used !== undefined) return `Already used this ${r.used}`
  const spend = def.turns?.[table]?.spend.find((x) => x.value === short!.property)?.label
  return spend === undefined ? `Costs ${short!.needs} ${valueLabel(def, table, short!.property)}, you have ${short!.has}` : `You have no ${spend} left`
}

/**
 * Why a fighter can't take each of these actions now (VTTER-374), by action, for the ones it can't: whatever their timing, and on
 * anyone's turn. For whoever controls it alone. An action held back by something the GameSet has no words for only says it can't be done.
 */
export function whyNot(rules: FightRules, fight: Fight, entity: string, names: readonly string[]): Record<string, string> {
  const s = fight.state
  const e = s.entities.find((x) => x.id === entity)
  const no = (why: string) => Object.fromEntries(names.map((n) => [n, why]))
  if (!e || !names.length) return {}
  if (s.over) return no('The fight is over')
  if (!e.inPlay) return no('Out of the fight')
  const engine = fightEngine(rules, fight)
  const known = new Set(offers(engine, s, space, entity).map((o) => o.action))
  const mayNow = (name: string) => engine.actions[name]?.timing === 'any-time' || s.turn.active === entity
  const refused = refusalsOf(engine, s, space, entity, rules.def.turns?.[e.table]?.needs ?? [], names)
  return Object.fromEntries(names.flatMap((name) => {
    if (!mayNow(name)) return [[name, 'Only on your turn']]
    if (known.has(name)) return []
    const r = refused.find((x) => x.action === name)
    return [[name, r ? whyOf(rules.def, e.table, r) : 'Not possible now']]
  }))
}

/** Who an action may be aimed at from where whoever acts stands, and what the map needs to show it. */
function aimView(rules: FightRules, engine: Engine, s: BattleState, field: Field | undefined, entity: string, o: Offer):
  Pick<ActionView, 'targets' | 'rangeName' | 'far' | 'unsure' | 'area'> {
  const targets = o.targets
  const goes = field ? aimOf(rules, engine, s, field, entity, o.action) : undefined
  // Aimed at nobody, but it still has a place to go.
  if (field && !targets && goes?.shape?.kind === 'strip' && field.at[entity] !== undefined) {
    return { targets, rangeName: goes.reach ? bandName(goes.reach) : null, area: { ...goes.shape, ...(goes.reach ? { reach: goes.reach.id } : {}) } }
  }
  if (!field || !targets || !goes) return { targets }
  const rangeName = goes.reach ? bandName(goes.reach) : null
  const from = field.at[entity]
  const none = targets.filter((t) => field.at[t] === undefined)
  if (goes.shape && from !== undefined) {
    return { targets, rangeName, ...(none.length ? { unsure: none } : {}), area: { ...goes.shape, ...(goes.reach ? { reach: goes.reach.id } : {}) } }
  }
  const stands = targets.map((id) => ({ id, how: standing(field, goes.reach, entity, id) }))
  const far = stands.flatMap(({ id, how }) => (typeof how === 'object' ? [{ id, why: how.why }] : []))
  const unsure = stands.filter(({ how }) => how === 'unknown').map(({ id }) => id)
  return {
    targets: targets.filter((t) => !far.some((f) => f.id === t)), rangeName,
    ...(far.length ? { far } : {}), ...(unsure.length ? { unsure } : {}),
  }
}

/** One log line as this member may read it, or nothing. A player never reads a target number, a margin or a foe's note: a card says those they may know. */
function describe(def: CombatDef, entry: LogEntry, name: (id: string) => string, gm: boolean, isFoe: (id: string) => boolean,
  told: Set<string>, lineName: (row: string) => string | undefined): string | null {
  switch (entry.kind) {
    case 'round': return `Round ${entry.round}`
    case 'draw': return `A hand draws ${entry.count}`
    case 'card': return `${cardText(def, entry.card)} is played${entry.sleeved ? ' from a sleeve' : ''}`
    case 'combo': return `Combo: ${entry.members.map(name).join(' + ')}`
    case 'passed': return `${cardText(def, entry.card)} is passed`
    case 'turn': return `${name(entry.entity)}'s turn`
    case 'roll':
      // A pick out of so many things says what it picked in a note of its own.
      if (entry.sides === undefined) return null
      if (!gm && !entry.shared && isFoe(entry.entity)) return null
      // A player hears what the GM rolled in all, as at a table: the die beside it would give away what the foe adds.
      if (entry.by === 'gm') return gm || entry.shared ? `The GM rolls ${entry.dice.join(', ')}: ${entry.total}${gm && entry.against !== undefined ? ` against ${entry.against}` : ''}` : `The GM rolls ${entry.total}`
      return `${name(entry.entity)} rolls ${entry.dice.join(', ')}: ${entry.total}${gm && entry.against !== undefined ? ` against ${entry.against}` : ''}`
    case 'change':
      if (typeof entry.to === 'object' || (!gm && (isFoe(entry.entity) || !told.has(entry.property)))) return null
      // The action that picked it says its name already.
      if (entry.property === def.characters.attacks?.held) return null
      return `${name(entry.entity)}: ${label(entry.property)} ${String(entry.to)}`
    case 'condition': return `${name(entry.entity)} ${entry.applied ? 'is' : 'is no longer'} ${label(entry.name)}`
    case 'note': return !gm && isFoe(entry.entity) ? null : entry.text ? `${name(entry.entity)}: ${noteText(entry.text, name)}` : null
    case 'action': return `${name(entry.entity)}: ${actionName(def, entry.action)}${entry.row && lineName(entry.row) ? ` (${lineName(entry.row)})` : ''}${entry.target ? ` → ${name(entry.target)}` : ''}`
    case 'removed': return `${name(entry.entity)} is out of the fight`
    case 'returned': return `${name(entry.entity)} is back in the fight`
    case 'over': return 'The fight is over'
    // It says something, so the newest line a page is sent never goes back to an older one.
    case 'undone': return 'Undone'
    default: return null
  }
}
