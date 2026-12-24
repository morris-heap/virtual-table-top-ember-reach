// A roll as everyone reads it (VTTER-333, docs/decisions/2026-12-24-roll-results.md): how it came out in the GameSet's own
// words, what was rolled, the total, and the dice. The same card is on the stage, in the table log, in a fight and on the
// sheet. The API stores a card whole and sends each member `cardView` of it. Pure, and it names no game.
import type { Tone } from './tones.ts'

export interface CardDice { sides: number; faces: number[]; name?: string; minus?: true }

/**
 * One step of a sum, in the order it is worked out: dice or a number added, or everything so far multiplied, or divided and
 * rounded down.
 */
export interface SumPart { op: 'add' | 'times' | 'divide'; value: number; dice?: { sides: number; faces: number[] }; label?: string }
/** How a number a roll came to adds up, such as its damage. `name` is the GameSet's word for it. */
export interface Sum { name: string; parts: SumPart[]; total: number }

/** What the parts of a sum come to, and whether a division along the way was rounded down. */
export function workOut(parts: readonly SumPart[]): { total: number; rounded: boolean } {
  let total = 0
  let rounded = false
  for (const { op, value } of parts) {
    if (op === 'add') total += value
    else if (op === 'times') total *= value
    else {
      rounded ||= total % value !== 0
      total = Math.floor(total / value)
    }
  }
  return { total, rounded }
}

/** One result of a roll: most have one, a roll against several foes has one for each. As stored, with everything in it. */
export interface RollResult {
  /** The GameSet's word for it. Absent when it has none for this roll. */
  degree?: string
  tone?: Tone
  /** What came of it, such as the damage. */
  text?: string
  /** How what came of it adds up. */
  sums?: Sum[]
  /** The number to meet, and what the GameSet calls it. */
  target?: { name: string; value: number }
  /** What the GM called the check for. Never a player's. */
  label?: string
  /** Every member may read the word. */
  open?: true
  /** Every member may read the target: the Game's setting was on when it was rolled. */
  targetOpen?: true
}

export interface RollCard {
  who: string
  /** What was rolled, such as "Insight (Wits + Insight)". '' for dice thrown freely. */
  what: string
  dice: CardDice[]
  added: { label: string; value: number }[]
  total: number
  /** The first die's face, when the GameSet has a degree for that face alone. */
  natural?: number
  /** More dice rolled for it that no result's sum shows. They aren't in the total. */
  more?: CardDice[]
  results?: RollResult[]
}

/** A result as one member is sent it. `only` is what the GM sees here and players don't: all of it, or the target. */
export interface ResultView {
  degree?: string
  tone?: Tone
  text?: string
  sums?: Sum[]
  target?: { name: string; value: number }
  label?: string
  only?: 'all' | 'target'
}
export type RollCardView = Omit<RollCard, 'results'> & { results?: ResultView[] }

const diceView = (dice: CardDice[]): CardDice[] =>
  dice.map(d => ({ sides: d.sides, faces: [...d.faces], ...(d.name === undefined ? {} : { name: d.name }), ...(d.minus ? { minus: true as const } : {}) }))

const sumView = (s: Sum): Sum => ({
  name: s.name, total: s.total,
  parts: s.parts.map(p => ({
    op: p.op, value: p.value,
    ...(p.dice ? { dice: { sides: p.dice.sides, faces: [...p.dice.faces] } } : {}),
    ...(p.label === undefined ? {} : { label: p.label }),
  })),
})

function resultView(r: RollResult, gm: boolean): ResultView[] {
  if (!gm && !r.open) return []
  return [{
    ...(r.degree === undefined ? {} : { degree: r.degree }),
    ...(r.tone === undefined ? {} : { tone: r.tone }),
    ...(r.text === undefined ? {} : { text: r.text }),
    ...(r.sums?.length ? { sums: r.sums.map(sumView) } : {}),
    ...(r.target && (gm || r.targetOpen) ? { target: { name: r.target.name, value: r.target.value } } : {}),
    ...(gm && r.label ? { label: r.label } : {}),
    ...(gm && !r.open ? { only: 'all' as const } : gm && r.target && !r.targetOpen ? { only: 'target' as const } : {}),
  }]
}

/** A card as a member may see it, copied field by field: a player gets a result's word and its target only where each is open. */
export function cardView(c: RollCard, gm: boolean): RollCardView {
  const results = (c.results ?? []).flatMap(r => resultView(r, gm))
  return {
    who: c.who, what: c.what, total: c.total, dice: diceView(c.dice),
    added: c.added.map(a => ({ label: a.label, value: a.value })),
    ...(c.natural === undefined ? {} : { natural: c.natural }),
    ...(c.more?.length ? { more: diceView(c.more) } : {}),
    ...(results.length ? { results } : {}),
  }
}
