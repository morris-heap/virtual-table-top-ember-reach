import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRng, BASE, VARIANTS, V032, V035, V049, V050, foeDamageDice } from '../src/rules.ts';
import { atLevel, chipFor, fight, newDreadChips, newParty, runFight, startSession, takeDread, newTally, type HeroData, type BeastData, type FightOptions, type EncounterFoe } from '../src/sim.ts';
import { v030Fingerprint } from './fingerprint.ts';

const load = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const heroes: HeroData[] = load('../heroes.v0.30.json').heroes;
const bestiary = new Map((load('../../../data/bestiary.json').enemies as BeastData[]).map((b) => [b.id, b]));
const pick = (...ids: string[]) => ids.map((id) => heroes.find((h) => h.id === id)!);

test('every hero and encounter foe exists', () => {
  assert.equal(heroes.length, 9);
  for (const e of load('../encounters.json').encounters) for (const f of e.foes) assert.ok(bestiary.has(f.id), f.id);
});

test("each encounter foe's Wits is its bestiary Wits (GM guide §2.1)", () => {
  const wits = (id: string) => (bestiary.get(id) as unknown as { attributes: { wits: number } }).attributes.wits;
  for (const e of load('../encounters.json').encounters) for (const f of e.foes) assert.equal(f.wits ?? 0, wits(f.id), f.id);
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

test('v0.30 still plays exactly as it did (fingerprint over fixed seeds)', () => {
  // Wins, rounds, Wounds and Grit lost for each encounter, then adventures completed, Wounds and Grit lost.
  // Recorded on 2026-12-15 with foe Wits from the GM guide and a seeded shuffle for Scald Pot's zone. These must match
  // on every Node version CI or a person might use: if a change for later rulesets moves them, it touched v0.30.
  assert.deepEqual(v030Fingerprint(), {
    vent: [200, 508, 4, 1289], leak: [200, 360, 0, 422], camp: [200, 444, 3, 2064], raiders: [200, 759, 29, 2900],
    boss: [200, 646, 75, 4195], pocketwarden: [100, 34, 2905], 'pocketwarden-camp': [100, 51, 3669],
  });
});

// ---- Core rules v0.31 and later (the card rules)

const V31_OPTS: FightOptions = { heatPolicy: 'none', dreadPolicy: 'spend', dreadReserve: 0, bets: 'big' };
const PARTY = ['bram', 'vesh', 'tally', 'tamsin'];

test('a v0.31 fight is repeatable with the same seed', () => {
  const a = runFight(pick(...PARTY), [{ id: 'pocketwarden', count: 1, wits: 2 }], bestiary, V032, makeRng(42), V31_OPTS);
  const b = runFight(pick(...PARTY), [{ id: 'pocketwarden', count: 1, wits: 2 }], bestiary, V032, makeRng(42), V31_OPTS);
  assert.deepEqual(a, b);
});

test('hero hands average about 1.65–1.85 cards; a swarm always draws exactly 1 (§6.1)', () => {
  const rng = makeRng(8);
  const t = newTally();
  for (let i = 0; i < 300; i++) runFight(pick(...PARTY), [{ id: 'bloatmice', count: 2, swarm: 5 }], bestiary, V032, rng, V31_OPTS, t);
  const avg = t.cards.heroCards / t.cards.heroHands;
  assert.ok(avg > 1.6 && avg < 1.9, `${avg}`);
  assert.equal(t.cards.foeCards, t.cards.foeHands);
});

test('a Boss draws its hand plus 1 card per two heroes, past the 3-card limit', () => {
  const cases: [string[], number][] = [[['bram', 'vesh'], 1], [PARTY, 2], [[...PARTY, 'odda'], 3]];
  for (const [ids, extra] of cases) {
    const rng = makeRng(3);
    const t = newTally();
    for (let i = 0; i < 200; i++) runFight(pick(...ids), [{ id: 'pocketwarden', count: 1, wits: 2 }], bestiary, { ...V032, aceSteal: false }, rng, V31_OPTS, t);
    const avg = t.cards.foeCards / t.cards.foeHands;
    // 1.85 from the Wits Test (Wits +2) plus the extra cards. Heroes who die drop the extra, so allow a little under.
    assert.ok(avg > 1.6 + extra && avg < 1.95 + extra, `${ids.length} heroes: ${avg}`);
  }
});

test('the Pocketwarden attacks twice on every card', () => {
  const rng = makeRng(6);
  const t = newTally();
  // Without Inside Out, whose big attack lands on top of the two.
  for (let i = 0; i < 300; i++) runFight(pick(...PARTY), [{ id: 'pocketwarden', count: 1, wits: 2 }], bestiary, VARIANTS['v0.32-no-inside-out'], rng, { ...V31_OPTS, dreadPolicy: 'none' }, t);
  // Each turn is 2 attacks, cut short only when the fight ends mid-turn.
  const perTurn = t.cards.bossAttacks / t.cards.bossTurns;
  assert.ok(perTurn > 1.9 && perTurn <= 2, `${perTurn}`);
});

test('both GM styles land foe attacks at the same rate in play, and a foe crits 5% of the time', () => {
  const rate = (rules: typeof V032) => {
    const rng = makeRng(12);
    const t = newTally();
    for (let i = 0; i < 1500; i++) runFight(pick(...PARTY), [{ id: 'grubbin', count: 4, wits: 1 }], bestiary, rules, rng, { ...V31_OPTS, dreadPolicy: 'none' }, t);
    const d = t.dodges;
    const all = Object.values(d).reduce((s, n) => s + n, 0);
    return { hit: (d.half + d.full + d.critical) / all, crit: d.critical / all };
  };
  const s = rate(V032);
  const g = rate(VARIANTS['v0.32-dice']);
  assert.ok(Math.abs(s.hit - g.hit) < 0.02, `${s.hit} vs ${g.hit}`);
  assert.ok(Math.abs(s.crit - 0.05) < 0.01 && Math.abs(g.crit - 0.05) < 0.01, `${s.crit} ${g.crit}`);
});

test('combos only happen with combos on; sleeved cards only interrupt with sleeves on', () => {
  const run = (rules: typeof V032) => {
    const rng = makeRng(14);
    const t = newTally();
    for (let i = 0; i < 300; i++) runFight(pick(...PARTY), [{ id: 'paper-admiral', count: 1 }, { id: 'drift-raider', count: 2 }], bestiary, rules, rng, V31_OPTS, t);
    return t.cards;
  };
  const on = run(V032);
  assert.ok(on.combos > 0 && on.sleeved > 0);
  const off = run({ ...V032, combos: false, sleeves: false, aceSteal: false });
  assert.equal(off.combos, 0);
  assert.equal(off.sleeved, 0);
  assert.equal(off.interrupts, 0);
});

test('Inside Out (GM guide v0.9): phase 2 at half Grit, a shown big attack on top of his attacks', () => {
  const run = (rules: typeof V032) => {
    const rng = makeRng(16);
    const t = newTally();
    for (let i = 0; i < 300; i++) runFight(pick(...PARTY), [{ id: 'pocketwarden', count: 1, wits: 2 }], bestiary, rules, rng, V31_OPTS, t);
    return t.cards;
  };
  const off = run(VARIANTS['v0.32-no-inside-out']);
  assert.equal(off.phase2s + off.bigShown + off.bigLanded, 0);
  const on = run(V032);
  assert.ok(on.phase2s > 250, `${on.phase2s}`); // nearly every fight gets him to half Grit
  assert.ok(on.bigShown > 0 && on.bigLanded > 0 && on.bigLanded <= on.bigShown);
  // 3d8 + 2 averages 15.5, or 7 on a Glancing hit, so the average landed hit sits between them (doubled on a critical).
  const avg = on.bigDamage / on.bigLanded;
  assert.ok(avg > 7 && avg < 22, `${avg}`);
  // On top of his attacks: his turns still average about 2 ordinary attacks each.
  assert.ok(on.bossAttacks / on.bossTurns > 1.8, `${on.bossAttacks / on.bossTurns}`);
});

test('the bestiary Pocketwarden matches the GM guide stat block (Grit, Defense, Attack DC, damage dice)', () => {
  const guide = readFileSync(new URL('../../../rules/gm-guide.md', import.meta.url), 'utf8');
  const block = guide.slice(guide.indexOf('### The Pocketwarden (Boss'));
  const m = /Defense (\d+) · Grit (\d+) · Attack DC (\d+), (\d+)d(\d+)(?: \+ (\d+))? damage/.exec(block);
  assert.ok(m, 'no Pocketwarden stat line in rules/gm-guide.md');
  const [, defense, grit, attackDc, n, sides, bonus] = m.map((x) => Number(x ?? 0));
  const pw = bestiary.get('pocketwarden')!;
  assert.deepEqual([pw.defense, pw.grit, pw.attackDc], [defense, grit, attackDc]);
  // data/bestiary.json keeps flat damage; the GM guide §2.2 table turns it into the printed dice.
  assert.deepEqual(foeDamageDice(pw.damage), [{ n, sides, bonus }]);
});

test('v0.32 foe groups: each foe acts once a round, plus one bonus attack per extra card (v0.31: all act on every card)', () => {
  const run = (rules: typeof V032) => {
    const rng = makeRng(17);
    const t = newTally();
    for (let i = 0; i < 400; i++) runFight(pick(...PARTY), [{ id: 'grubbin', count: 8, wits: 1 }], bestiary, rules, rng, { ...V31_OPTS, dreadPolicy: 'none' }, t);
    return t.cards;
  };
  const a = run(VARIANTS['v0.31']);
  const c = run(V032);
  assert.equal(a.bonusAttacks, 0);
  // Bonus attacks: one per card after the first. Never more than the extra cards dealt; fewer, because a fight often
  // ends before a group's later cards come up, and a sleeved Ace isn't played.
  const extra = c.foeCards - c.foeHands;
  assert.ok(c.bonusAttacks > 0.4 * extra && c.bonusAttacks <= extra, `${c.bonusAttacks} of ${extra}`);
  // Fewer foe attacks a round than rule A, where all 8 act on every card.
  assert.ok(c.foeAttacks / c.rounds < 0.8 * (a.foeAttacks / a.rounds), `${c.foeAttacks / c.rounds} vs ${a.foeAttacks / a.rounds}`);
});

test('betting every swing loses chips to the GM; never betting loses none', () => {
  const run = (bets: FightOptions['bets']) => {
    const rng = makeRng(15);
    const t = newTally();
    for (let i = 0; i < 300; i++) runFight(pick(...PARTY), [{ id: 'grubbin', count: 4, wits: 1 }], bestiary, V032, rng, { ...V31_OPTS, bets }, t);
    return t.chips;
  };
  assert.equal(run('never').bets, 0);
  const every = run('every');
  assert.ok(every.bets > 0 && every.dreadFromBets > 0);
  // Each bet costs the hero between 0.4 and 0.8 chips (let it ride keeps a Strong success's chip).
  const cost = every.chipsLostToBets / every.bets;
  assert.ok(cost > 0.4 && cost < 0.8, `${cost}`);
});

test('the GM gambles only the colours it is told to, paying each one\'s worth (§6.8)', () => {
  const spent = (gambles: 'white' | 'red' | 'all') => {
    const rng = makeRng(3); const tally = newTally();
    for (let i = 0; i < 200; i++) {
      runFight(pick('bram', 'vesh', 'tally', 'tamsin'), [{ id: 'pocketwarden', count: 1 }], bestiary, V032, rng, { heatPolicy: 'none', dreadPolicy: 'spend', dreadReserve: 0, gambles } as FightOptions, tally);
    }
    return tally.dreadSpent;
  };
  const white = spent('white'); const red = spent('red'); const all = spent('all');
  assert.ok(white.Gamble > 0 && white['Red gamble'] === undefined);
  assert.ok(red['Red gamble'] > 0 && red['Red gamble'] % 2 === 0 && red['Blue chip'] === undefined);
  assert.ok(all['Blue chip'] > 0 && all['Blue chip'] % 3 === 0);
});

const POCKETWARDEN = [{ id: 'pocketwarden', count: 1 }];

test('v0.35: the GM draws a chip for every two heroes, rounded up, from the bag the heroes use (§6.8)', () => {
  for (const [heroes, chips] of [[1, 1], [2, 1], [3, 2], [4, 2], [5, 3]]) {
    const dread = newDreadChips(heroes, makeRng(heroes));
    assert.equal(dread.chips!.length, chips);
    assert.equal(dread.bag.size, 48 - chips);
    assert.equal(dread.pool, dread.chips!.reduce((n: number, c) => n + c, 0));
  }
  assert.equal(newDreadChips(4, makeRng(1), 2).chips!.length, 4);
});

test('v0.35: one chip pays, the cheapest that covers it, and two never add up (§6.8)', () => {
  const dread = newDreadChips(0, makeRng(1));
  takeDread(dread, 1); takeDread(dread, 1); takeDread(dread, 3);
  assert.equal(chipFor(dread, 1), 1);
  assert.equal(chipFor(dread, 2), 3);
  dread.chips!.pop();
  assert.equal(chipFor(dread, 2), undefined);
});

test('v0.35: no chip is made or lost in a fight, and beating the Boss empties the pot', () => {
  for (const crewAllIn of ['never', 'early'] as const) {
    let crews = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rng = makeRng(seed); const tally = newTally();
      const party = newParty(pick(...PARTY));
      const dread = newDreadChips(party.length, rng, 2);
      startSession(party, dread, rng, tally);
      const result = fight(party, POCKETWARDEN, bestiary, V035, rng, { ...V31_OPTS, bets: 'every', gambles: 'all', crewAllIn }, dread, tally);
      const held = party.reduce((n, h) => n + h.chips.length, 0);
      assert.equal(dread.bag.size + held + dread.chips!.length, 48, `seed ${seed}`);
      if (result.win) assert.equal(dread.chips!.length, 0);
      assert.ok(tally.chips.crewAllIns <= 1);
      crews += tally.chips.crewAllIns;
    }
    assert.equal(crews > 0, crewAllIn === 'early');
  }
});

test('v0.49: chips are drawn blind, one works a roll, and none is made or lost (§6.7, §6.8)', () => {
  assert.equal(V049.sessionDraw, 2);
  for (const spends of ['guard', 'attack'] as const) {
    let dread0 = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rng = makeRng(seed); const tally = newTally();
      const party = newParty(pick(...PARTY));
      const dread = newDreadChips(party.length, rng, 0, V049.heroesPerDread, V049.bagMix);
      dread0 += dread.chips!.length;
      startSession(party, dread, rng, tally, V049.sessionDraw);
      assert.deepEqual(party.map((h) => h.chips.length), party.map(() => 2));
      fight(party, POCKETWARDEN, bestiary, V049, rng, { ...V31_OPTS, bets: 'every', gambles: 'all', spends, whites: 'spend' }, dread, tally);
      const held = party.reduce((n, h) => n + h.chips.length, 0);
      assert.equal(dread.bag.size + held + dread.chips!.length, 48, `seed ${seed}`);
    }
    // The GM draws 2 for each hero.
    assert.equal(dread0, 60 * PARTY.length * 2);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// VTTER-371: a Boss that takes half damage until its counter is used.

const TOUGH = V050;
const BOSS = [{ id: 'pocketwarden', count: 1, wits: 2 }];
const BOSS_OPTS: FightOptions = { heatPolicy: 'plunder', dreadPolicy: 'spend', dreadReserve: 0, bets: 'big', gambles: 'all', spends: 'guard', whites: 'spend' };
const bossRuns = (rules: typeof V049, opts: Partial<FightOptions> = {}, n = 400) => {
  const rng = makeRng(371); const t = newTally(); let rounds = 0;
  for (let i = 0; i < n; i++) rounds += runFight(pick(...PARTY), BOSS, bestiary, rules, rng, { ...BOSS_OPTS, ...opts }, t).rounds;
  return { rounds: rounds / n, t, n };
};

test('a tough Boss shrugs off damage, and lasts longer', () => {
  const plain = bossRuns({ ...TOUGH, bossTough: 1 });
  const tough = bossRuns(TOUGH);
  assert.equal(plain.t.cards.shrugged, 0);
  assert.ok(tough.t.cards.shrugged > 0);
  assert.ok(tough.rounds > plain.rounds * 1.3, `${tough.rounds} vs ${plain.rounds}`);
});

test('nobody uses a counter nobody has found, and three clues find it', () => {
  const never = bossRuns({ ...TOUGH, cluesNeeded: 99 });
  assert.ok(never.t.cards.opened < never.n * 0.05); // by luck: a combo knocks him Prone while someone is pocketed
  const told = bossRuns({ ...TOUGH, cluesAtStart: 3 });
  assert.equal(told.t.cards.studies, 0);
  assert.ok(told.t.cards.opened > told.n * 0.9);
  assert.ok(told.rounds < never.rounds);
});

test('studying finds the counter, and only heroes told to study do', () => {
  assert.equal(bossRuns(TOUGH).t.cards.studies, 0);
  const one = bossRuns(TOUGH, { study: 1 });
  assert.ok(one.t.cards.studies > 0 && one.t.cards.found > 0);
  assert.ok(bossRuns(TOUGH, { study: 2 }).t.cards.foundRounds / bossRuns(TOUGH, { study: 2 }).t.cards.found < one.t.cards.foundRounds / one.t.cards.found);
});

test('what gets past the half damage, and how long the counter lasts, change how much he shrugs off', () => {
  const told = { ...TOUGH, cluesAtStart: 3 };
  assert.ok(bossRuns({ ...TOUGH, bossPierce: 'crits' }).t.cards.shrugged < bossRuns({ ...TOUGH, bossPierce: 'none' }).t.cards.shrugged);
  assert.ok(bossRuns({ ...told, bossOpenFor: 'turn' }).t.cards.shrugged > bossRuns({ ...told, bossOpenFor: 'fight' }).t.cards.shrugged);
});

test('bossAttacks sets how often a Boss attacks on each turn', () => {
  const once = bossRuns({ ...V049, bossAttacks: 1, insideOut: false });
  const twice = bossRuns({ ...V049, bossAttacks: 2, insideOut: false });
  const perTurn = (r: typeof once) => r.t.cards.bossAttacks / r.t.cards.bossTurns;
  assert.ok(perTurn(once) <= 1 && perTurn(twice) > 1.5, `${perTurn(once)} ${perTurn(twice)}`);
});

test('the other Bosses can be fought at their level, and their counters used', () => {
  const party = pick(...PARTY).map((h) => atLevel(h, 5));
  for (const e of load('../encounters.json').bosses as { id: string; foes: EncounterFoe[] }[]) {
    const f = e.foes[0];
    assert.equal(f.wits, (bestiary.get(f.id) as unknown as { attributes: { wits: number } }).attributes.wits, f.id);
    const best = new Map(bestiary).set(f.id, { ...bestiary.get(f.id)!, grit: 200 });
    const t = newTally(); const rng = makeRng(7);
    for (let i = 0; i < 60; i++) runFight(party, e.foes, best, { ...TOUGH, cluesAtStart: 3 }, rng, BOSS_OPTS, t);
    assert.ok(t.cards.opened > 20, `${e.id} ${t.cards.opened}`);
  }
});

test('atLevel grows a hero by core rules §9, and leaves level 1 alone', () => {
  const [bram] = pick('bram');
  assert.equal(atLevel(bram, 1), bram);
  const nine = atLevel(bram, 9);
  assert.equal(nine.grit, bram.grit + 5 * 8);
  assert.equal(nine.attrs.might, 5); // the cap
  assert.deepEqual([nine.attack.dice, nine.attack.die], [1, 12]); // d8, Ignited, two steps up
  assert.equal(nine.attack.toHit, 5 + 4 + 1); // Might, Melee 4 and Proficiency
  // Each Calling's growth is the core rules' own (§4).
  const rules = readFileSync(new URL('../../../rules/core-rules.md', import.meta.url), 'utf8');
  for (const h of heroes) {
    const part = new RegExp(`### 4\\.\\d+ (?:The )?${h.calling}[\\s\\S]*?\\*\\*Grit\\*\\* \\d+ \\+ (\\d+)/level`).exec(rules);
    assert.ok(part, h.calling);
    assert.equal(h.gritPerLevel, Number(part[1]), h.name);
  }
});
