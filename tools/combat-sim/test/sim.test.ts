import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRng, BASE, VARIANTS } from '../src/rules.ts';
import { runFight, newTally, type HeroData, type BeastData } from '../src/sim.ts';

const load = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const heroes: HeroData[] = load('../heroes.v0.30.json').heroes;
const bestiary = new Map((load('../../../data/bestiary.json').enemies as BeastData[]).map((b) => [b.id, b]));
const pick = (...ids: string[]) => ids.map((id) => heroes.find((h) => h.id === id)!);

test('every hero and encounter foe exists', () => {
  assert.equal(heroes.length, 9);
  for (const e of load('../encounters.json').encounters) for (const f of e.foes) assert.ok(bestiary.has(f.id), f.id);
});

test('a fight is repeatable with the same seed', () => {
  const party = pick('bram', 'vesh', 'tally', 'tamsin');
  const foes = [{ id: 'grubbin', count: 4 }];
  const a = runFight(party, foes, bestiary, BASE, makeRng(42));
  const b = runFight(party, foes, bestiary, BASE, makeRng(42));
  assert.deepEqual(a, b);
});

test('a full party beats one Grubbin almost every time, quickly', () => {
  const rng = makeRng(1);
  let wins = 0; let rounds = 0;
  for (let i = 0; i < 500; i++) {
    const r = runFight(pick('bram', 'vesh', 'tally', 'tamsin'), [{ id: 'grubbin', count: 1 }], bestiary, BASE, rng);
    if (r.win) wins++;
    rounds += r.rounds;
  }
  assert.ok(wins >= 495);
  assert.ok(rounds / 500 <= 2.5);
});

test('measured hit rates track the exact odds (Odda +7 vs Grubbin Defense 12, no Heat)', () => {
  const rng = makeRng(5);
  const tally = newTally();
  for (let i = 0; i < 3000; i++) {
    runFight(pick('odda'), [{ id: 'grubbin', count: 1 }], bestiary, VARIANTS['no-glancing'], rng, { heatPolicy: 'none' }, tally);
  }
  const c = tally.heroAttacksByHero.odda;
  const n = Object.values(c).reduce((s, x) => s + x, 0);
  const landed = (c.hit + c.strong + c.triumph) / n;
  // Wound Perils pull it slightly under 80%.
  assert.ok(landed > 0.74 && landed < 0.83, `landed ${landed}`);
  assert.equal(c.glancing, 0);
});

test('a lone weak hero can go Down and lose', () => {
  const rng = makeRng(9);
  let losses = 0;
  const tally = newTally();
  for (let i = 0; i < 300; i++) {
    const r = runFight(pick('lark'), [{ id: 'paper-admiral', count: 1 }], bestiary, BASE, rng, { heatPolicy: 'plunder' }, tally);
    if (!r.win) losses++;
  }
  assert.ok(losses > 0);
  assert.ok(tally.downs > 0);
});
