import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, VARIANTS, attackResult, dodgeResult, attackOdds, dodgeOdds, parseDamage, customRules, makeRng, plunderRoll } from '../src/rules.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('attack results follow §2.1 and §6.4', () => {
  assert.equal(attackResult(1, 30, 12, BASE), 'fumble');
  assert.equal(attackResult(20, 5, 12, BASE), 'triumph');
  assert.equal(attackResult(10, 17, 12, BASE), 'strong');
  assert.equal(attackResult(10, 16, 12, BASE), 'hit');
  assert.equal(attackResult(10, 12, 12, BASE), 'hit');
  assert.equal(attackResult(10, 9, 12, BASE), 'glancing');
  assert.equal(attackResult(10, 8, 12, BASE), 'miss');
  assert.equal(attackResult(10, 9, 12, VARIANTS['no-glancing']), 'miss');
});

test('spells keep Success at a cost unless the variant drops it', () => {
  assert.equal(attackResult(10, 10, 12, BASE, true), 'glancing');
  assert.equal(attackResult(10, 10, 12, VARIANTS['no-glancing'], true), 'miss');
});

test('dodge results follow §6.5', () => {
  assert.equal(dodgeResult(1, 30, 12, BASE), 'critical');
  assert.equal(dodgeResult(20, 3, 12, BASE), 'triumph');
  assert.equal(dodgeResult(12, 17, 12, BASE), 'strong');
  assert.equal(dodgeResult(7, 12, 12, BASE), 'avoid');
  assert.equal(dodgeResult(6, 9, 12, BASE), 'half');
  assert.equal(dodgeResult(5, 8, 12, BASE), 'full');
});

test('exact odds match the worked numbers: +7 vs Defense 12', () => {
  const o = attackOdds(7, 12, BASE);
  near(o.hit + o.strong + o.triumph, 0.8);
  near(o.glancing, 0.15);
  near(o.strong + o.triumph, 0.55);
  const n = attackOdds(7, 14, VARIANTS['no-glancing-def2']);
  near(n.hit + n.strong + n.triumph, 0.7);
  near(n.glancing, 0);
});

test('exact odds match the worked numbers: Dodge +5 vs Attack DC 12', () => {
  const d = dodgeOdds(5, 12, BASE);
  near(d.avoid + d.strong + d.triumph, 0.7);
  near(d.half, 0.15);
  near(d.full + d.critical, 0.15);
});

test('bestiary damage strings parse', () => {
  assert.deepEqual(parseDamage('5 (spoon-handled spear)'), { damage: 5, attacks: 1 });
  assert.deepEqual(parseDamage('7 x2'), { damage: 7, attacks: 2 });
  assert.deepEqual(parseDamage('8 sting + 4'), { damage: 12, attacks: 1 });
  assert.deepEqual(parseDamage('12 x2 (rapier)'), { damage: 12, attacks: 2 });
  assert.deepEqual(parseDamage('3 (one attack per swarm)'), { damage: 3, attacks: 1 });
});

test('custom variants override the base', () => {
  const r = customRules(BASE, 'glancingAttacks=false,defenseBonus=1');
  assert.equal(r.glancingAttacks, false);
  assert.equal(r.defenseBonus, 1);
  assert.throws(() => customRules(BASE, 'nope=1'));
});

test('the RNG repeats with a seed, and Plunder dice step d4 → d6 → d8', () => {
  const a = makeRng(7); const b = makeRng(7);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
  const rng = makeRng(3);
  for (let i = 0; i < 200; i++) {
    const p = plunderRoll(rng, 1); assert.ok(p >= 1 && p <= 4);
    const q = plunderRoll(rng, -5); assert.ok(q <= -1 && q >= -8);
  }
  assert.equal(plunderRoll(rng, 0), 0);
});
