import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRng, BASE } from '../src/rules.ts';
import { runFight, newTally, type HeroData, type BeastData, type EncounterFoe, type FightOptions } from '../src/sim.ts';
import { runAdventure, type Adventure } from '../src/adventure.ts';

const load = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const heroes: HeroData[] = load('../heroes.v0.30.json').heroes;
const bestiary = new Map((load('../../../data/bestiary.json').enemies as BeastData[]).map((b) => [b.id, b]));
const encFile = load('../encounters.json');
const encounters = new Map<string, EncounterFoe[]>(encFile.encounters.map((e: { id: string; foes: EncounterFoe[] }) => [e.id, e.foes]));
const pick = (...ids: string[]) => ids.map((id) => heroes.find((h) => h.id === id)!);
const SPEND: FightOptions = { heatPolicy: 'plunder', dreadPolicy: 'spend', dreadReserve: 0 };
const HOLD: FightOptions = { heatPolicy: 'plunder', dreadPolicy: 'none', dreadReserve: 0 };

test('every adventure scene points at a known encounter', () => {
  for (const a of encFile.adventures as Adventure[]) {
    for (const s of a.scenes) if (s.kind === 'fight') assert.ok(encounters.has(s.encounter), s.encounter);
  }
});

test('the GM spends Dread only when the policy says so', () => {
  const party = pick('bram', 'vesh', 'tally', 'tamsin');
  const held = newTally();
  const spent = newTally();
  const rng = makeRng(3);
  for (let i = 0; i < 200; i++) {
    runFight(party, [{ id: 'pocketwarden', count: 1 }], bestiary, BASE, rng, HOLD, held);
    runFight(party, [{ id: 'pocketwarden', count: 1 }], bestiary, BASE, rng, SPEND, spent);
  }
  assert.deepEqual(held.dreadSpent, {});
  assert.ok((spent.dreadSpent['Pocket a hero'] ?? 0) > 0);
  assert.ok((spent.dreadSpent['Boss extra turn'] ?? 0) > 0);
  assert.ok(held.dreadGained > 0, 'Natural 1s give the GM Dread');
});

test('an unsealed Reach Leak comes back in the boss fight', () => {
  const adv = (encFile.adventures as Adventure[]).find((a) => a.id === 'pocketwarden')!;
  const rng = makeRng(11);
  let reformed = 0; let sealed = 0;
  for (let i = 0; i < 100; i++) {
    // No Flamekeeper: nobody can cast Seal the Breach.
    const r = runAdventure(pick('bram', 'vesh', 'odda', 'mako'), adv, encounters, bestiary, BASE, rng, SPEND);
    if (r.reformed) reformed++;
    if (r.sealed) sealed++;
  }
  assert.equal(sealed, 0);
  // It re-forms on round 3, and this party often wins before then.
  assert.ok(reformed > 0);
});

test('a short rest recovers half your Grit, and Grit carries between scenes', () => {
  const adv: Adventure = {
    id: 't', name: 't',
    scenes: [
      { kind: 'test', name: 'impossible', attr: 'grace', dc: 99, damage: '1d4' },
      { kind: 'rest', type: 'short' },
      { kind: 'fight', encounter: 'leak' },
    ],
  };
  const r = runAdventure(pick('bram', 'vesh', 'tally', 'tamsin'), adv, encounters, bestiary, BASE, makeRng(2), HOLD);
  assert.equal(r.atLastFight?.gritPct, 1);
  const noRest: Adventure = { ...adv, scenes: [adv.scenes[0], adv.scenes[2]] };
  const r2 = runAdventure(pick('bram', 'vesh', 'tally', 'tamsin'), noRest, encounters, bestiary, BASE, makeRng(2), HOLD);
  assert.ok(r2.atLastFight!.gritPct < 1);
});

test('an adventure run is repeatable with the same seed', () => {
  const adv = (encFile.adventures as Adventure[])[1];
  const a = runAdventure(pick('lark', 'odda', 'mako', 'nim'), adv, encounters, bestiary, BASE, makeRng(5), SPEND);
  const b = runAdventure(pick('lark', 'odda', 'mako', 'nim'), adv, encounters, bestiary, BASE, makeRng(5), SPEND);
  assert.deepEqual(a, b);
});
