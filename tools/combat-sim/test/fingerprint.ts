// A fingerprint of the v0.30 rules path: wins, rounds, Wounds and Grit lost over fixed seeds.
// sim.test.ts checks it, so changes for later rulesets can't quietly change v0.30.

import { readFileSync } from 'node:fs';
import { makeRng, BASE } from '../src/rules.ts';
import { runFight, newTally, type HeroData, type BeastData, type EncounterFoe } from '../src/sim.ts';
import { runAdventure, type Adventure } from '../src/adventure.ts';

const load = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

export function v030Fingerprint(): Record<string, number[]> {
  const heroes: HeroData[] = load('../heroes.v0.30.json').heroes;
  const bestiary = new Map((load('../../../data/bestiary.json').enemies as BeastData[]).map((b) => [b.id, b]));
  // Pin the Pocketwarden to his numbers when this was recorded (GM guide v0.8), so a change of data doesn't read as a
  // change of code.
  bestiary.set('pocketwarden', { ...bestiary.get('pocketwarden')!, grit: 70, damage: '8' });
  const enc: { encounters: { id: string; foes: EncounterFoe[] }[]; adventures: Adventure[] } = load('../encounters.json');
  // Pin foe Wits to what was recorded (GM guide v0.9 gave only the starter foes Wits; the rest were 0 until VTTER-180).
  const recordedWits: Record<string, number> = { mistmimic: 0, 'drift-raider': 0, 'kite-raider': 0, 'paper-admiral': 0 };
  for (const e of enc.encounters) for (const f of e.foes) if (f.id in recordedWits) f.wits = recordedWits[f.id];
  const party = ['bram', 'vesh', 'tally', 'tamsin'].map((id) => heroes.find((h) => h.id === id)!);
  const out: Record<string, number[]> = {};
  for (const e of enc.encounters) {
    const rng = makeRng(77);
    const t = newTally();
    let wins = 0; let rounds = 0;
    for (let i = 0; i < 200; i++) {
      const r = runFight(party, e.foes, bestiary, BASE, rng, { heatPolicy: 'plunder', dreadPolicy: 'spend', dreadReserve: 0 }, t);
      wins += Number(r.win); rounds += r.rounds;
    }
    out[e.id] = [wins, rounds, t.wounds, t.gritLost];
  }
  const em = new Map(enc.encounters.map((e) => [e.id, e.foes]));
  for (const a of enc.adventures) {
    const rng = makeRng(78);
    const t = newTally();
    let done = 0;
    for (let i = 0; i < 100; i++) {
      const r = runAdventure(party, a, em, bestiary, BASE, rng, { heatPolicy: 'plunder', dreadPolicy: 'spend', dreadReserve: 3 }, t);
      done += Number(r.complete);
    }
    out[a.id] = [done, t.wounds, t.gritLost];
  }
  return out;
}
