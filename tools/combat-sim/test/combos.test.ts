import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heroDamage, makeRng, rollDie } from '../src/rules.ts';

test('an Aces Hearts and Clubs finisher hit with d8 + 2 averages about 66 (§6.14)', () => {
  // Clubs counts as a natural 20, a Strong success (+1 die) that doubles; Hearts adds 4 dice; Aces explode them all.
  const { dice, multiplier } = heroDamage('triumph', { dice: 1 + 4 });
  assert.deepEqual({ dice, multiplier }, { dice: 6, multiplier: 2 });
  // An exploding d8 averages 4.5 × 8 / 7.
  const exact = (dice * (4.5 * 8 / 7) + 2) * multiplier;
  assert.equal(Math.round(exact), 66);
  const rng = makeRng(7);
  const runs = 100_000;
  let total = 0;
  for (let n = 0; n < runs; n++) {
    let damage = 2;
    for (let i = 0; i < dice; i++) damage += rollDie(rng, 8, true);
    total += damage * multiplier;
  }
  assert.ok(Math.abs(total / runs - exact) < 0.3, `simulated ${total / runs}, expected ${exact}`);
});
