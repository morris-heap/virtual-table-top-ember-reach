// `npm run sim`: rules/fissionbreak.md §10 at full size through the table engine, and the time each request takes
// (VTTER-133, for ADR 0014). SIM_SCALE=0.1 runs a tenth of it. Prints markdown tables to compare with §10.

import { it } from 'vitest'
import { act, beginTurn, newBattle } from '../engine/gameset/battle.ts'
import { openSpace } from '../engine/gameset/space.ts'
import { fissionbreak } from './fissionbreak.ts'
import { OVERPULLING, battleTable, rollingTable } from './section10.ts'
import { activation, battles, seeded, type Counter } from './sim.ts'

// Node's process, without making the app's types depend on Node.
const node = (globalThis as unknown as { process: { env: Record<string, string | undefined>; version: string; platform: string } }).process
const scale = Number(node.env.SIM_SCALE ?? 1)
const pct = (x: number) => `${(100 * x).toFixed(1)}%`

it('reproduces §10', () => {
  const rng = seeded(133)
  const lines: string[] = []

  const n = Math.round(200_000 * scale)
  lines.push(`Rolling (${n.toLocaleString('en')} activations per cell): engine (§10)`, '', '| Frame | Flux | No overpull | +1 | +2 | +3 |', '|---|---|---|---|---|---|')
  const cells = rollingTable()
  for (let at = 0; at < cells.length; at += 4) {
    const row = cells.slice(at, at + 4).map((cell) => {
      let checks = 0
      let dice = 0
      for (let i = 0; i < n; i++) {
        const r = activation(cell.frame, cell.flux, cell.overpull, rng)
        if (r.breakCheck) checks++
        dice += r.dice
      }
      return `${pct(checks / n)} (${(dice / n).toFixed(1)}) [§10 ${Math.round(cell.breakCheck * 100)}%${cell.dice ? ` (${cell.dice})` : ''}]`
    })
    lines.push(`| ${cells[at]!.frame} | ${cells[at]!.flux} | ${row.join(' | ')} |`)
  }

  const m = Math.round(10_000 * scale)
  const counter: Counter = { actions: 0 }
  const started = performance.now()
  lines.push('', `Points (${m.toLocaleString('en')} battles each)`, '', '| Battle | First Side wins | Rounds | §10 |', '|---|---|---|---|')
  for (const row of battleTable()) {
    const r = battles(m, [row.first, row.second], [1, 1], rng, counter)
    lines.push(`| ${row.first.length} ${row.first[0]} vs ${row.second.length} ${row.second[0]} | ${pct(r.wins)} | ${r.rounds.toFixed(1)} | ${pct(row.wins)}, ${row.rounds} |`)
  }
  lines.push('', 'Overpulling: three Cadmium against three that overpull by 1', '', '| First Side overpulls | Wins | §10 |', '|---|---|---|')
  const cadmium = Array<string>(3).fill('cadmium')
  for (const { overpull, wins } of OVERPULLING) {
    const r = battles(m, [cadmium, cadmium], [overpull, 1], rng, counter)
    lines.push(`| +${overpull} | ${pct(r.wins)} | ${pct(wins)} |`)
  }
  const elapsed = performance.now() - started

  // One Fire on its own, start to finish: check the offer, pay, roll, damage, Flux and any Break check.
  const fires = Math.round(20_000 * scale)
  const base = newBattle(fissionbreak, [
    { id: 'a', table: 'frame', row: 'cadmium', side: 'first', at: 0, facing: 0 },
    { id: 'b', table: 'frame', row: 'cadmium', side: 'second', at: 1, facing: 0 },
  ], ['first', 'second'])
  base.entities[0]!.values.dice = [6, 6]
  base.turn = { ...base.turn, round: 1, side: 'first', active: 'a' }
  const fireStart = performance.now()
  for (let i = 0; i < fires; i++) act(fissionbreak, base, openSpace, { entity: 'a', action: 'fire', row: 'rivet-gun', target: 'b', die: 0 }, rng)
  const perFire = (1000 * (performance.now() - fireStart)) / fires
  const pullStart = performance.now()
  const turn = { ...base, turn: { ...base.turn, active: null } }
  for (let i = 0; i < fires; i++) beginTurn(fissionbreak, turn, openSpace, 'a', rng, [5])
  const perPull = (1000 * (performance.now() - pullStart)) / fires

  lines.push('', `Time: ${counter.actions.toLocaleString('en')} requests in ${(elapsed / 1000).toFixed(1)} s, ` +
    `${((1000 * elapsed) / counter.actions).toFixed(0)} µs each (turns, actions and offers, as the battles ran them). ` +
    `One Fire: ${perFire.toFixed(0)} µs. One pull of 5 Rods: ${perPull.toFixed(0)} µs. Node ${node.version}, ${node.platform}.`)
  console.log(lines.join('\n'))
}, 0)
