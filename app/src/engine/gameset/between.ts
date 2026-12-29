// What a character does between fights (VTTER-232), such as resting or rolling for food: an action of the GameSet's version
// run by the table engine on one character alone, from its sheet and live values, as a fight would run it. The GameSet's
// adventure.json (`rests`, `rolls`) says which actions. Pure, with an injected RNG, and nothing here names any one game.
import { act, newBattle, offers, resume } from './battle.ts'
import { characterRow, type Fight, type FightRules, fightEngine, fightLive, type LiveShapes, type LiveValue, whyNot } from './fight.ts'
import { RuleError } from './run.ts'
import { openSpace } from './space.ts'
import type { Answer, LogEntry, Question, Rng } from './types.ts'

export interface AloneCharacter { sheet: Record<string, unknown>; maxima: Record<string, number | null>; live: Record<string, LiveValue> }

/** An action to take, and what is already settled of what it asks: an option, a number, or `min` or `max` for one. */
export interface AloneAction { action: string; answers?: Record<string, string | number> }

/** Where an action stopped to ask something: every answer so far, and the draws that led there. */
export interface Asked { answers: Answer[]; draws: number[] }

export type AloneOutcome =
  | { ask: Extract<Question, { kind: 'option' | 'number' }>; so: Asked }
  /** The live values it changed, and the dice it rolled. */
  | { live: Record<string, LiveValue>; rolls: Extract<LogEntry, { kind: 'roll' }>[] }

const YOU = 'you'

/** The most tries at an action to find what its questions lead to. */
const WAYS_TRIED = 60

/**
 * The ways the action can go by what it asks (VTTER-374): each list of answers that ends differently, so nothing is asked where every
 * answer comes to the same. The dice are held still while it looks. A number asked for is not looked into.
 */
export function waysAlone(rules: FightRules, c: AloneCharacter, action: string, shapes: LiveShapes): string[][] {
  const ends = new Map<string, string[]>()
  const next: string[][] = [[]]
  for (let tried = 0; next.length && tried < WAYS_TRIED; tried++) {
    const answers = next.shift()!
    const out = actAlone(rules, c, { action }, shapes, () => 0.5, { answers, draws: [] })
    if ('ask' in out) {
      if (out.ask.kind === 'option') next.push(...out.ask.options.map((o) => [...answers, o]))
      continue
    }
    const end = JSON.stringify(out.live)
    if (!ends.has(end)) ends.set(end, answers)
  }
  return [...ends.values()]
}

/** A fight with nobody else in it. */
function alone(rules: FightRules, c: AloneCharacter): Fight {
  const { table } = rules.def.characters
  const you = characterRow(rules, c)
  const rows: Fight['rows'] = { [table]: { [YOU]: you.row } }
  const state = newBattle(fightEngine(rules, { rows } as Fight), [{ id: YOU, table, row: YOU, side: rules.def.sides[0], at: 0, facing: 0 }], rules.def.sides)
  state.entities[0]!.conditions = you.conditions.map((name) => ({ name, carried: {} }))
  return { state, rows, names: {}, owners: { [YOU]: YOU }, logStart: 0 }
}

/** Whether the rules let the character take this action now. */
export function canAlone(rules: FightRules, c: AloneCharacter, action: string): boolean {
  const fight = alone(rules, c)
  return offers(fightEngine(rules, fight), fight.state, openSpace, YOU).some((o) => o.action === action)
}

/** Why the rules don't let the character take each of these now, for the ones they don't (VTTER-374). */
export const whyAlone = (rules: FightRules, c: AloneCharacter, actions: readonly string[]): Record<string, string> => whyNot(rules, alone(rules, c), YOU, actions)

const settled = (q: Question, answers: AloneAction['answers']): Answer | undefined => {
  if (!('as' in q) || !answers || !Object.hasOwn(answers, q.as)) return undefined
  const v = answers[q.as]!
  return q.kind === 'number' && (v === 'min' || v === 'max') ? q[v] : v
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Takes the action, up to the first question nobody has answered. `so` goes on from an earlier one. */
export function actAlone(rules: FightRules, c: AloneCharacter, what: AloneAction, shapes: LiveShapes, rng: Rng, so: Asked = { answers: [], draws: [] }): AloneOutcome {
  if (!canAlone(rules, c, what.action)) throw new RuleError('That can\'t be done now')
  const fight = alone(rules, c)
  const engine = fightEngine(rules, fight)
  const answers = [...so.answers]
  let { draws } = so
  for (;;) {
    const out = act(engine, fight.state, openSpace, { entity: YOU, action: what.action }, resume(rng, draws), answers)
    if (out.pending) {
      const q = out.pending
      const known = settled(q, what.answers)
      draws = out.draws
      if (known !== undefined) { answers.push(known); continue }
      if (q.kind !== 'option' && q.kind !== 'number') throw new RuleError('Only a choice or a number can be asked here')
      return { ask: q, so: { answers, draws } }
    }
    const before = fightLive(rules, fight, shapes).characters[YOU]!
    const after = fightLive(rules, { ...fight, state: out.state }, shapes).characters[YOU]!
    return {
      live: Object.fromEntries(Object.entries(after).filter(([id, v]) => !same(v, before[id]))),
      rolls: out.state.log.flatMap((l) => (l.kind === 'roll' ? [l] : [])),
    }
  }
}
