import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE, VARIANTS, attackResult, dodgeResult, attackOdds, dodgeOdds, parseDamage, customRules, makeRng, plunderRoll,
  V032, foeAttackOdds, diceStyleAttack, storytellerAttack, foeDamageDice, averageDice, FOE_DICE, rollDie, stepDie,
  heroDamage, LADDER,
} from '../src/rules.ts';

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

test('custom variants can set a string rule', () => {
  assert.equal(customRules(V032, 'gmStyle=dice').gmStyle, 'dice');
});

// ---- Core rules v0.31

test('both GM styles give identical odds for every Dodge and Attack DC (§6.5)', () => {
  const story = { ...V032, gmStyle: 'storyteller' as const };
  const dice = { ...V032, gmStyle: 'dice' as const };
  for (let dodge = -2; dodge <= 9; dodge++) {
    for (let dc = 8; dc <= 20; dc++) {
      const a = foeAttackOdds(dodge, dc, story);
      const b = foeAttackOdds(dodge, dc, dice);
      for (const k of Object.keys(a) as (keyof typeof a)[]) near(a[k], b[k]);
      near(a.critical, 0.05); // a foe crits 5% of the time either way
    }
  }
});

test('the GM style mirror: the GM d20 is 21 minus the hero d20, and a modifier flips sides', () => {
  for (let d = 1; d <= 20; d++) {
    for (const mod of [-3, 0, 4]) {
      const s = storytellerAttack(21 - d, 21 - d + 5 + mod, 13, V032);
      const g = diceStyleAttack(d, mod, 13, 5, V032);
      assert.deepEqual(s, g, `GM d20 ${d}, modifier ${mod}`);
    }
  }
  // A foe's Strong success: the hero misses the dodge by 6 or more.
  assert.equal(storytellerAttack(4, 7, 13, V032).foeStrong, true);
  assert.equal(storytellerAttack(5, 8, 13, V032).foeStrong, false);
});

test('foe damage dice match the GM guide table and its averages (§2.2)', () => {
  for (const [avg, d] of Object.entries(FOE_DICE)) assert.ok(Math.abs(averageDice([d]) - Number(avg)) <= 0.5, avg);
  assert.deepEqual(foeDamageDice('5 (spoon-handled spear)'), [{ n: 2, sides: 4, bonus: 0 }]);
  assert.deepEqual(foeDamageDice('8'), [{ n: 2, sides: 6, bonus: 1 }]);
  assert.deepEqual(foeDamageDice('7 x2'), [{ n: 2, sides: 6, bonus: 0 }]);
  assert.deepEqual(foeDamageDice('8 sting + 4'), [{ n: 2, sides: 6, bonus: 1 }, { n: 1, sides: 4, bonus: 2 }]);
  assert.deepEqual(foeDamageDice('2d8 + 3'), [{ n: 2, sides: 8, bonus: 3 }]);
  assert.deepEqual(parseDamage('2d6+1 x2'), { damage: 8, attacks: 2 });
  assert.throws(() => foeDamageDice('13'));
});

test('exploding dice roll again on the highest face; plain dice never exceed it', () => {
  const rng = makeRng(11);
  let over = 0;
  for (let i = 0; i < 4000; i++) {
    assert.ok(rollDie(rng, 6, false) <= 6);
    const e = rollDie(rng, 6, true);
    assert.notEqual(e % 6, 0); // a total that's a multiple of 6 would mean it stopped on a 6
    if (e > 6) over++;
  }
  // It explodes 1 time in 6.
  assert.ok(over / 4000 > 0.14 && over / 4000 < 0.19, `${over}`);
});

test('the Spark die ladder steps d4 … d12, 2d6, 2d8 (§6.4)', () => {
  assert.deepEqual(stepDie(8, 0), { n: 1, sides: 8 });
  assert.deepEqual(stepDie(8, 1), { n: 1, sides: 10 });
  assert.deepEqual(stepDie(8, 2), { n: 1, sides: 12 });
  assert.deepEqual(stepDie(12, 1), { n: 2, sides: 6 });
  assert.deepEqual(stepDie(12, 2), { n: 2, sides: 8 });
  assert.deepEqual(stepDie(12, 9), LADDER[LADDER.length - 1]);
  assert.throws(() => stepDie(7, 1));
});

test('v0.31 hero damage: Strong success +1 die, a critical doubles after it, a red bet doubles or triples', () => {
  assert.deepEqual(heroDamage('hit', { dice: 1 }), { dice: 1, multiplier: 1 });
  assert.deepEqual(heroDamage('strong', { dice: 1 }), { dice: 2, multiplier: 1 });
  assert.deepEqual(heroDamage('triumph', { dice: 1 }), { dice: 2, multiplier: 2 });
  assert.deepEqual(heroDamage('glancing', { dice: 1 }), { dice: 1, multiplier: 0.5 });
  assert.deepEqual(heroDamage('glancing', { dice: 1, isSpell: true }), { dice: 1, multiplier: 1 });
  assert.deepEqual(heroDamage('strong', { dice: 1, isSpell: true }), { dice: 1, multiplier: 1 });
  assert.deepEqual(heroDamage('triumph', { dice: 1, isSpell: true }), { dice: 1, multiplier: 2 });
  assert.deepEqual(heroDamage('hit', { dice: 1, redBet: true }), { dice: 1, multiplier: 2 });
  assert.deepEqual(heroDamage('triumph', { dice: 1, redBet: true }), { dice: 2, multiplier: 3 });
  // The worked number (dice damage decision): a d8 + 2 critical averages 2 × (4.5 + 4.5 + 2) = 22.
  const c = heroDamage('triumph', { dice: 1 });
  assert.equal(c.multiplier * (c.dice * 4.5 + 2), 22);
});
