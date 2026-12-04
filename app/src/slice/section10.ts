// rules/fissionbreak.md §10, read from the rules file so the tests and the `sim` script check the numbers it states
// today (VTTER-133). The prose numbers are kept here, each next to the sentence it comes from.

import rules from '../../../rules/fissionbreak.md?raw'

const section = rules.slice(rules.indexOf('## 10. The math'), rules.indexOf('## Open questions'))
const rows = (text: string) => text.split('\n').filter((line) => line.startsWith('|') && !/^\|\s*-/.test(line))
  .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))

/** "Rolling": the chance of a Break check, and the average dice, by Frame, starting Flux and Rods overpulled (0–3). */
export interface RollingCell { frame: string; flux: number; overpull: number; breakCheck: number; dice?: number }
export function rollingTable(): RollingCell[] {
  const table = section.slice(section.indexOf('**Rolling.**'), section.indexOf('**Break checks.**'))
  return rows(table).slice(1).flatMap(([frame, flux, ...cells]) => cells.map((cell, overpull) => {
    const m = /^(\d+)%(?: \(([\d.]+)\))?$/.exec(cell!)
    if (!m) throw new Error(`Can't read "${cell}" in §10`)
    return { frame: frame!.toLowerCase(), flux: Number(flux), overpull, breakCheck: Number(m[1]) / 100, ...(m[2] ? { dice: Number(m[2]) } : {}) }
  }))
}

/** "Points": equal-points battles, the first Side's wins and the average rounds. */
export interface BattleRow { first: string[]; second: string[]; wins: number; rounds: number }
export function battleTable(): BattleRow[] {
  const table = section.slice(section.indexOf('**Points.**'), section.indexOf('**Overpulling.**'))
  const roster = (text: string) => {
    const [count, frame] = text.trim().split(' ')
    return Array<string>(Number(count)).fill(frame!.toLowerCase())
  }
  return rows(table).slice(1).map(([battle, wins, rounds]) => {
    const [first, second] = battle!.replace(/\s*\(\d+\)$/, '').split(' vs ')
    return { first: roster(first!), second: roster(second!), wins: Number(wins!.replace('%', '')) / 100, rounds: Number(rounds) }
  })
}

/** "Break checks. One over: Scram 50%, Breach 33%, Meltdown 17%. Two over: 33% each. Three over: 17%, 33%, 50%. Four or more over: no Scram." */
export const BREAK_ODDS: Record<number, [number, number, number]> = {
  1: [3 / 6, 2 / 6, 1 / 6],
  2: [2 / 6, 2 / 6, 2 / 6],
  3: [1 / 6, 2 / 6, 3 / 6],
  4: [0, 2 / 6, 4 / 6],
}

/**
 * "Hitting. No modifiers, against a Cadmium (Guard 7): Rivet gun and Rail lance 60%, Arc cutter and Neutron lamp 70%,
 * Slag mortar 50%. Against an Isotope (Guard 8), each is 10 points lower. Lock or a rear arc adds 20 points."
 */
export const HIT_VS_CADMIUM: Record<string, number> = {
  'rivet-gun': 0.6, 'rail-lance': 0.6, 'arc-cutter': 0.7, 'neutron-lamp': 0.7, 'slag-mortar': 0.5,
}
export const ISOTOPE_LOWER = 0.1
export const LOCK_OR_REAR = 0.2

/** "Three Cadmium against three that overpull by 1: never overpulling wins 39%, +2 whenever it is safe wins 43%, and +3 wins 43%." */
export const OVERPULLING: { overpull: number; wins: number }[] = [
  { overpull: 0, wins: 0.39 }, { overpull: 2, wins: 0.43 }, { overpull: 3, wins: 0.43 },
]
