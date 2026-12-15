import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/rules.ts';
import { Bag, chipCap, sessionDraw, stoke, flare, settleBet, newChipTally, type Stack } from '../src/chips.ts';

const stack = (...chips: (1 | 2 | 3)[]): Stack => ({ chips: [...chips], level: 1 });

test('the bag holds 25 white, 15 red and 8 blue; the cap is 5 + level (§6.7)', () => {
  assert.equal(new Bag().size, 48);
  assert.equal(chipCap(1), 6);
  assert.equal(chipCap(4), 9);
});

test('a session draw takes 3 chips, stopping at the cap', () => {
  const rng = makeRng(1); const bag = new Bag(); const t = newChipTally();
  const s = stack();
  sessionDraw(s, bag, rng, t);
  assert.equal(s.chips.length, 3);
  const full = stack(1, 1, 1, 1, 1);
  sessionDraw(full, bag, rng, t);
  assert.equal(full.chips.length, 6);
  assert.equal(bag.size, 48 - 4);
});

test('Stoke 1 takes a white chip, Stoke 2 a red; at the cap it is wasted', () => {
  const bag = new Bag(); const t = newChipTally();
  const s = stack();
  stoke(s, bag, 1, t); stoke(s, bag, 2, t);
  assert.deepEqual(s.chips, [1, 2]);
  const full = stack(1, 1, 1, 1, 1, 1);
  stoke(full, bag, 1, t);
  assert.equal(full.chips.length, 6);
  assert.equal(t.wasted, 1);
});

test('a Flare pays with chips worth at least the cost, and gives no change', () => {
  const bag = new Bag();
  const s = stack(3);
  assert.ok(flare(s, bag, 1));
  assert.deepEqual(s.chips, []); // a blue paid for a 1-Heat Flare
  const t = stack(1, 1);
  assert.ok(!flare(t, bag, 3));
  assert.deepEqual(t.chips, [1, 1]);
  const u = stack(1, 2, 1);
  assert.ok(flare(u, bag, 2));
  assert.deepEqual(u.chips, [1, 1]);
});

test('let it ride: a won bet keeps its chip only on a Strong success; a lost bet becomes Dread', () => {
  const bag = new Bag(); const t = newChipTally();
  const s = stack(2, 1);
  assert.equal(settleBet(s, bag, 2, true, true, t), 0);
  assert.deepEqual(s.chips, [2, 1]);
  assert.equal(settleBet(s, bag, 1, true, false, t), 0);
  assert.deepEqual(s.chips, [2]);
  assert.equal(settleBet(s, bag, 2, false, false, t), 2);
  assert.deepEqual(s.chips, []);
  assert.equal(t.bets, 3);
  assert.equal(t.chipsLostToBets, 2);
  assert.equal(t.dreadFromBets, 2);
});
