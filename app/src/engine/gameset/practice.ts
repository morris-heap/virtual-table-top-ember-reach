// A roll tried from the character sheet, outside a Game (VTTER-89): the sheet's own line rolled once by the table
// engine against a target number the player types. Nothing is saved, on the sheet or anywhere else. The GameSet's combat.json
// (`practice`) says which action it is, what the made-up target holds and what can be added. Pure, with an injected RNG, and
// nothing here names any one game.

import type { PracticeRule } from '../../../../tools/importer/src/gameset/combat.ts'
import { act, newBattle, read, resume } from './battle.ts'
import { type AttackLine, characterRow, type Fight, type FightRules, type LiveValue, takeAttacks, withRows } from './fight.ts'
import { lineRow } from './attackRow.ts'
import { heldLines } from './attacks.ts'
import { RuleError } from './run.ts'
import { openSpace } from './space.ts'
import { rollCards } from './rollCards.ts'
import { cardView, type RollCardView } from '../rollCard.ts'
import type { Answer, Rng, Value } from './types.ts'

export type { PracticeRule }

/** The character on the sheet, which needs no id: it is the only one there. */
export interface PracticeCharacter { sheet: Record<string, unknown>; maxima: Record<string, number | null> }

export interface PracticeSetup {
  target: number
  /** By Entity value, how much of each amount. */
  amounts: Record<string, number>
  /** For each of the GameSet's choices, the option picked. */
  choices: number[]
}

/** A practice roll so far: the result, or a question to answer first with the draws that led to it. */
export type PracticeRoll =
  | { ask: { label: string; options: string[] }; draws: number[]; answers: Answer[] }
  | { cards: RollCardView[] }

const YOU = 'you'
const DUMMY = 'practice'

/** The place on the sheet of each line that can be tried. */
export const canPractise = (rules: FightRules, sheet: Record<string, unknown>): number[] =>
  rules.def.practice && rules.def.characters.attacks ? heldLines(rules.def.characters.attacks, sheet).map((l) => l.at) : []

function place(rules: FightRules, { sheet, maxima }: PracticeCharacter) {
  const { def } = rules
  const practice = def.practice
  if (!practice || !def.characters.attacks) throw new RuleError('This game has no practice rolls')
  // What the sheet keeps of the live values, such as lasting injuries, counts as it would at the table.
  const live = Object.fromEntries(def.mirror.filter((m) => sheet[m.live] !== undefined).map((m) => [m.live, sheet[m.live] as LiveValue]))
  const you = characterRow(rules, { sheet, maxima, live })
  const rows: Fight['rows'] = { [def.characters.table]: { [YOU]: you.row }, [def.foes.table]: { [DUMMY]: { ...practice.dummy } } }
  const at = (id: string, table: string, side: string, n: number) => ({ id, table, row: id, side, at: n, facing: 0 })
  const state = newBattle(withRows(rules.engine, rows), [at(YOU, def.characters.table, def.sides[0], 0), at(DUMMY, def.foes.table, def.sides[1], 1)], def.sides)
  state.entities[0]!.conditions = you.conditions.map((name) => ({ name, carried: {} }))
  Object.assign(state.game, practice.game)
  state.turn.active = YOU
  const lines = takeAttacks(rules, rows, state, YOU, sheet)
  return { practice, state, lines, engine: withRows(rules.engine, rows) }
}

/** The one on that line of the sheet, with its warnings. */
export function practiceLine(rules: FightRules, character: PracticeCharacter, line: number): AttackLine | undefined {
  return place(rules, character).lines.find((l) => l.row === lineRow(YOU, line))
}

/** Rolls one line of the sheet. `answers` and `draws` go on from a question it asked. */
export function practise(rules: FightRules, character: PracticeCharacter, line: number, setup: PracticeSetup, rng: Rng,
  answers: Answer[] = [], draws: number[] = []): PracticeRoll {
  const { practice, state, lines, engine } = place(rules, character)
  const row = lineRow(YOU, line)
  if (!lines.some((l) => l.row === row)) throw new RuleError('That line can\'t be rolled')
  const [you, dummy] = state.entities as [typeof state.entities[0], typeof state.entities[0]]
  const { value, min, max } = practice.target
  dummy.values[value] = Math.min(max, Math.max(min, Math.trunc(setup.target)))
  you.values[rules.def.characters.attacks!.held] = row
  for (const a of practice.amounts) {
    const n = Math.min(a.max, Math.max(0, Math.trunc(setup.amounts[a.value] ?? 0)))
    you.values[a.value] = Number(read(engine, state, openSpace, YOU, a.value)) + n
  }
  practice.choices.forEach((c, i) => Object.assign(you.values, c.options[setup.choices[i] ?? 0]?.set as Record<string, Value> | undefined))
  const out = act(engine, state, openSpace, { entity: YOU, action: practice.action, target: DUMMY }, resume(rng, draws), answers)
  if (out.pending) {
    if (out.pending.kind !== 'option') throw new RuleError('A practice roll asks only for a choice')
    return { ask: { label: out.pending.as, options: out.pending.options }, draws: out.draws, answers }
  }
  // The player typed the number to meet, so nothing is kept from them.
  const words = {
    labels: rules.def.labels, name: (id: string) => (id === YOU ? String(character.sheet.name || 'You') : 'the target'),
    label: (id: string) => id, actionName: (id: string) => id, lineName: () => undefined,
  }
  const name = lines.find((l) => l.row === row)!.name
  return {
    cards: rollCards(out.state.log, words, () => true).map(({ card }) => cardView({
      ...card, what: name, results: card.results?.map((r) => ({ ...r, targetOpen: true as const })),
    }, false)),
  }
}
