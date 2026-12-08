// One fight, played out turn by turn (core rules §6). Heroes roll everything; foes never roll except initiative.
// Party state (Grit, Ember, Wounds) and the GM's Dread pool can carry from one fight to the next (adventure.ts).

import {
  type Rng, type Rules, type AttackResult, roll, rollDice, plunderRoll, attackResult, dodgeResult, parseDamage,
} from './rules.ts';

export type Attr = 'might' | 'grace' | 'wits' | 'lore' | 'spirit' | 'presence';
export const ATTRS: Attr[] = ['might', 'grace', 'wits', 'lore', 'spirit', 'presence'];

export interface HeroData {
  id: string; name: string; calling: string;
  grit: number; woundSlots: number; dodge: number; ember: number;
  attrs: Record<Attr, number>;
  attack: { name: string; toHit: number; attr: Attr; dice: number; die: number; bonus: number; ranged: boolean; magic: boolean; spell?: boolean };
  features: string[];
  /** Only the skill ranks the scene Tests read. */
  skills?: Record<string, number>;
}

export interface BeastData {
  id: string; name: string; tier: string; defense: number; grit: number; attackDc: number;
  damage: string; resolve: number | null; willDc: number | null; traits: string[]; tags: string[];
}

export interface EncounterFoe { id: string; count: number; swarm?: number; wits?: number }

export interface Hero {
  d: HeroData; grit: number; wounds: number; perils: Record<Attr, number>; ember: number;
  down: boolean; dead: boolean; deathFails: number; reaction: boolean; init: number;
  sulfur: boolean; secondWindUsed: boolean; openingUsed: boolean; deadeye: boolean;
  pocketed: boolean; aflame: boolean; frightened: boolean; nextTestPeril: number;
}

interface Foe {
  b: BeastData; key: string; grit: number; minions: number; startMinions: number; swarm: boolean;
  damage: number; attacks: number; boss: boolean; quarry: boolean;
}

/** The GM's Dread pool (§6.8). It lasts the whole session. */
export interface Dread { pool: number; gained: number; spent: Record<string, number> }

export interface Tally {
  attacks: Record<AttackResult, number>;
  dodges: Record<string, number>;
  heroAttacksByHero: Record<string, Record<AttackResult, number>>;
  heatStoked: number; heatWasted: number; heatSpent: number;
  wounds: number; downs: number; deaths: number; heals: number; gritLost: number; gritMax: number;
  dreadGained: number; dreadSpent: Record<string, number>;
}

export interface FightResult { win: boolean; rounds: number; tally: Tally; reinforced: boolean }

const emptyAttacks = (): Record<AttackResult, number> => ({ fumble: 0, miss: 0, glancing: 0, hit: 0, strong: 0, triumph: 0 });

export function newTally(): Tally {
  return {
    attacks: emptyAttacks(), dodges: { triumph: 0, strong: 0, avoid: 0, half: 0, full: 0, critical: 0 },
    heroAttacksByHero: {}, heatStoked: 0, heatWasted: 0, heatSpent: 0, wounds: 0, downs: 0, deaths: 0, heals: 0,
    gritLost: 0, gritMax: 0, dreadGained: 0, dreadSpent: {},
  };
}

export function newParty(data: HeroData[]): Hero[] {
  return data.map((d) => ({
    d, grit: d.grit, wounds: 0, perils: Object.fromEntries(ATTRS.map((a) => [a, 0])) as Record<Attr, number>,
    ember: d.ember, down: false, dead: false, deathFails: 0, reaction: true, init: 0,
    sulfur: false, secondWindUsed: false, openingUsed: false, deadeye: false,
    pocketed: false, aflame: false, frightened: false, nextTestPeril: 0,
  }));
}

export const newDread = (players: number): Dread => ({ pool: players, gained: 0, spent: {} });

/** A Natural 1 on any hero Test gives the GM 1 Dread (§6.8). */
export function fumbleDread(dread: Dread, tally: Tally) {
  dread.pool++; dread.gained++; tally.dreadGained++;
}

const MAX_ROUNDS = 40;
const HEAT_CAP = 6;

export interface FightOptions {
  heatPolicy: 'plunder' | 'none';
  dreadPolicy: 'spend' | 'none';
  /** Dread the GM keeps back for a later Boss; only Boss fights spend below it. */
  dreadReserve: number;
}
export const DEFAULT_OPTIONS: FightOptions = { heatPolicy: 'plunder', dreadPolicy: 'none', dreadReserve: 0 };

export interface Reinforcement { round: number; foe: EncounterFoe }

/** A fight with a fresh party and its own Dread pool. */
export function runFight(
  heroData: HeroData[], foeSpec: EncounterFoe[], bestiary: Map<string, BeastData>, rules: Rules, rng: Rng,
  opts: FightOptions = DEFAULT_OPTIONS, tally: Tally = newTally(),
): FightResult {
  return fight(newParty(heroData), foeSpec, bestiary, rules, rng, opts, newDread(heroData.length), tally);
}

export function fight(
  heroes: Hero[], foeSpec: EncounterFoe[], bestiary: Map<string, BeastData>, rules: Rules, rng: Rng,
  opts: FightOptions, dread: Dread, tally: Tally = newTally(), reinforcements: Reinforcement[] = [],
): FightResult {
  const has = (h: Hero, f: string) => h.d.features.includes(f);
  const spendDread = (what: string, cost: number, isBoss: boolean) => {
    if (opts.dreadPolicy !== 'spend') return false;
    const floor = isBoss ? 0 : opts.dreadReserve;
    if (dread.pool - cost < floor) return false;
    dread.pool -= cost;
    dread.spent[what] = (dread.spent[what] ?? 0) + cost;
    tally.dreadSpent[what] = (tally.dreadSpent[what] ?? 0) + cost;
    return true;
  };

  const foes: Foe[] = [];
  type Slot = { init: number; hero?: Hero; group?: string };
  const order: Slot[] = [];
  const placeGroup = (spec: EncounterFoe) => {
    const b = bestiary.get(spec.id);
    if (!b) throw new Error(`No foe "${spec.id}" in the bestiary`);
    const swarm = b.tier === 'minion';
    const boss = b.tier === 'boss';
    const { damage, attacks } = parseDamage(b.damage);
    const twice = boss && b.traits.some((t) => /attack twice/i.test(t));
    for (let i = 0; i < spec.count; i++) {
      const minions = swarm ? (spec.swarm ?? 5) : 1;
      foes.push({
        b, key: spec.id, grit: swarm ? minions : Math.max(1, Math.round(b.grit * rules.foeGritScale)),
        minions, startMinions: minions, swarm, damage, attacks: twice ? 2 : attacks, boss, quarry: false,
      });
    }
    // Initiative (§6.1): one roll per group; a Boss acts again every 10 lower.
    const init = roll(rng, 20) + (spec.wits ?? 0);
    const turns = boss ? Math.ceil(heroes.filter((h) => !h.dead).length / 2) : 1;
    for (let t = 0; t < turns; t++) order.push({ init: init - 10 * t, group: spec.id });
  };
  for (const spec of foeSpec) placeGroup(spec);

  const start = new Map(heroes.map((h) => [h, { grit: h.grit, wounds: h.wounds, dead: h.dead }]));
  for (const h of heroes) {
    if (h.dead) continue;
    h.init = roll(rng, 20) + h.d.attrs.wits;
    h.pocketed = false; h.aflame = false; h.frightened = false; h.nextTestPeril = 0; h.sulfur = false; h.deadeye = false;
    order.push({ init: h.init, hero: h });
  }
  const sortOrder = () => order.sort((a, b) => b.init - a.init || (a.hero ? -1 : 0) - (b.hero ? -1 : 0));
  sortOrder();

  // Corrin marks the biggest foe as Quarry (heroes.md tip).
  if (heroes.some((h) => has(h, 'quarry') && !h.dead)) {
    const big = [...foes].sort((a, b) => b.grit - a.grit)[0];
    if (big) big.quarry = true;
  }

  let heat = 0; // Heat empties at the end of each scene (§6.7), so every fight starts at 0.
  const stoke = () => {
    tally.heatStoked++;
    if (heat >= HEAT_CAP) tally.heatWasted++;
    else heat++;
  };

  const alive = () => foes.filter((f) => f.grit > 0);
  const standing = () => heroes.filter((h) => !h.down && !h.dead);
  const targetable = () => standing().filter((h) => !h.pocketed);
  const over = () => alive().length === 0 || standing().length === 0;
  const isBossFight = () => foes.some((f) => f.boss);

  /** Perils on a hero's Test: Wounds on that Attribute, Frightened, and a one-off Peril (Salt Spray). */
  function perilsFor(h: Hero, a: Attr) {
    let n = h.perils[a];
    if (h.frightened && foes.some((f) => f.key === 'mistmimic' && f.grit > 0)) n++;
    if (h.nextTestPeril > 0) { n++; h.nextTestPeril--; }
    return n;
  }

  function addWound(h: Hero) {
    h.wounds++;
    tally.wounds++;
    stoke();
    h.perils[ATTRS[roll(rng, 6) - 1]]++;
    if (h.wounds >= h.d.woundSlots && !h.down) {
      h.down = true;
      h.deathFails = 0;
      h.aflame = false;
      tally.downs++;
    }
  }

  function damageHero(h: Hero, dmg: number) {
    if (dmg <= 0 || h.dead) return;
    if (h.down || h.grit === 0) { addWound(h); return; }
    h.grit -= dmg;
    if (h.grit < 0) { h.grit = 0; addWound(h); }
  }

  function heal(h: Hero, amount: number) {
    h.grit = Math.min(h.d.grit, h.grit + amount);
    if (h.down && !h.dead && h.grit > 0) { h.down = false; h.deathFails = 0; }
    tally.heals++;
  }

  function damageFoe(f: Foe, dmg: number, extraMinion: boolean, magic: boolean) {
    if (f.swarm) {
      if (dmg >= 1) f.minions--;
      if (extraMinion) f.minions--;
      f.minions = Math.max(0, f.minions);
      f.grit = f.minions;
      return;
    }
    if (f.key === 'mistmimic' && !magic) dmg = Math.floor(dmg / 2); // Fog-bodied
    f.grit = Math.max(0, f.grit - dmg);
  }

  function pickTarget(h: Hero): Foe | undefined {
    const live = alive();
    if (has(h, 'quarry')) { const q = live.find((f) => f.quarry); if (q) return q; }
    return live.sort((a, b) => a.grit - b.grit)[0];
  }

  /** A hero dodge vs a DC (attacks and Dread abilities). */
  function dodge(h: Hero, dc: number, plunders = 0) {
    let bonus = h.d.dodge + rules.dodgeBonus;
    if (has(h, 'emberShield') && h.reaction && h.ember >= 1) { h.reaction = false; h.ember--; bonus += 3; }
    const d20 = roll(rng, 20);
    if (d20 === 1) fumbleDread(dread, tally);
    const res = dodgeResult(d20, d20 + bonus + plunderRoll(rng, plunders - perilsFor(h, 'grace')), dc + rules.attackDcBonus, rules);
    tally.dodges[res]++;
    if (res === 'strong' || res === 'triumph') stoke();
    return res;
  }

  /** A Test that isn't an attack or a dodge (Will, climbing out of a pocket). Returns true on success, Success at a cost included. */
  function test(h: Hero, bonus: number, attr: Attr, dc: number) {
    const d20 = roll(rng, 20);
    if (d20 === 1) { fumbleDread(dread, tally); return false; }
    if (d20 === 20) { stoke(); return true; }
    const total = d20 + bonus + plunderRoll(rng, -perilsFor(h, attr));
    if (total >= dc + 5) stoke();
    return total >= dc - 3;
  }

  function heroAttack(h: Hero, target: Foe, allowFlurry: boolean) {
    const a = h.d.attack;
    let plunders = 0;
    if (opts.heatPolicy === 'plunder' && heat > 0) { heat--; tally.heatSpent++; plunders++; }
    if (has(h, 'steadyAim')) plunders++;
    if (has(h, 'quarry') && target.quarry) plunders++;
    const net = plunders - perilsFor(h, a.attr);
    const d20 = roll(rng, 20);
    const total = d20 + a.toHit + plunderRoll(rng, net);
    const isSpell = !!a.spell;
    const dc = isSpell && target.b.resolve != null ? target.b.resolve + rules.resolveBonus : target.b.defense + rules.defenseBonus;
    let res = attackResult(d20, total, dc, rules, isSpell);
    if (h.deadeye && d20 === 19 && res !== 'fumble') res = 'triumph'; // Deadeye crits on 19–20
    if (res === 'fumble') fumbleDread(dread, tally);
    tally.attacks[res]++;
    (tally.heroAttacksByHero[h.d.id] ??= emptyAttacks())[res]++;
    if (res === 'fumble' || res === 'miss') { h.deadeye = false; return; }

    const dice = a.dice + (h.deadeye ? 1 : 0);
    h.deadeye = false;
    const one = () => (has(h, 'twinFang') ? Math.max(roll(rng, a.die), roll(rng, a.die)) : roll(rng, a.die));
    let dmg = a.bonus;
    // A Critical takes the maximum on one weapon die, then rolls that die again and adds it (§6.4).
    for (let i = 0; i < dice; i++) dmg += i === 0 && res === 'triumph' ? a.die + one() : one();
    const clean = res !== 'glancing' || isSpell;
    if (clean) {
      if (h.sulfur) dmg += roll(rng, 4);
      if (has(h, 'opening') && !h.openingUsed && heroes.some((o) => o !== h && !o.down && !o.dead && !o.pocketed && !o.d.attack.ranged)) {
        dmg += rollDice(rng, 2, 6);
        h.openingUsed = true;
      }
    }
    if (res === 'glancing' && !isSpell) dmg = Math.floor(dmg / 2);
    // A spell's Success at a cost works in full; its Strain is 1 Grit per Ember, and Ember Bolt and Radiant Lash cost 0.

    // Dread: the Paper Admiral Parries a hit, the Pocketwarden pockets an arrow or spell.
    if (target.key === 'paper-admiral' && dmg >= 6 && spendDread('Parry', 2, false)) dmg = 0;
    if (target.key === 'pocketwarden' && (a.ranged || isSpell) && dmg >= 8 && spendDread('Pocket It', 2, true)) dmg = 0;

    damageFoe(target, dmg, (res === 'strong' || res === 'triumph') && dmg > 0, a.magic);
    if (res === 'strong' || res === 'triumph') {
      stoke();
      if (allowFlurry && has(h, 'flurry')) {
        const next = target.grit > 0 ? target : pickTarget(h);
        if (next) heroAttack(h, next, false);
      }
    }
  }

  function areaAttack(h: Hero, target: Foe, bonusToHit: number, isSpell: boolean) {
    // Shatter / Volley vs a swarm: one roll; on a hit every Minion there drops (Grit 1 each).
    const d20 = roll(rng, 20);
    const total = d20 + bonusToHit + plunderRoll(rng, -perilsFor(h, h.d.attack.attr));
    const res = attackResult(d20, total, target.b.defense + rules.defenseBonus, rules, isSpell);
    if (res === 'fumble') fumbleDread(dread, tally);
    tally.attacks[res]++;
    (tally.heroAttacksByHero[h.d.id] ??= emptyAttacks())[res]++;
    if (res === 'fumble' || res === 'miss') return;
    if (res === 'glancing' && !isSpell) { damageFoe(target, 1, false, false); return; }
    target.minions = 0;
    target.grit = 0;
    if (res === 'strong' || res === 'triumph') stoke();
  }

  function heroTurn(h: Hero) {
    if (h.dead) return;
    if (h.down) {
      // Death roll (§6.6): d20 + Spirit, Spirit Wounds give a Peril. 10+ holds on; three failures and the hero dies.
      const d20 = roll(rng, 20);
      if (d20 === 1) fumbleDread(dread, tally);
      if (d20 === 20) { heal(h, 1); return; }
      if (d20 + h.d.attrs.spirit + plunderRoll(rng, -h.perils.spirit) < 10) {
        h.deathFails++;
        if (h.deathFails >= 3) { h.dead = true; tally.deaths++; }
      }
      return;
    }
    if (h.aflame) {
      damageHero(h, roll(rng, 6)); // Aflame: 1d6 at the start of your turn (§6.9)
      if (h.down || h.dead) return;
    }
    if (h.pocketed) {
      // Inside a pocket: climb out with an Athletics or Grace Test, DC 13. Athletics ranks aren't on the hero data.
      if (test(h, Math.max(h.d.attrs.grace, h.d.attrs.might), 'grace', 13)) h.pocketed = false;
      return;
    }
    if (h.aflame && h.grit <= 10) { h.aflame = false; return; } // spend the Action putting it out
    if (has(h, 'sulfur') && !h.sulfur && h.ember >= 1) { h.ember--; h.sulfur = true; }
    if (has(h, 'secondWind') && !h.secondWindUsed && h.grit <= h.d.grit / 2 && h.ember >= 1) {
      h.ember--; h.secondWindUsed = true; heal(h, roll(rng, 6) + h.d.attrs.might);
    }
    if (has(h, 'deadeye') && h.ember >= 2) { h.ember -= 2; h.deadeye = true; }

    if (has(h, 'mendWounds') && h.ember >= 1) {
      const downed = heroes.find((o) => o.down && !o.dead);
      const low = heroes.filter((o) => !o.down && !o.dead && o.grit <= o.d.grit / 3).sort((x, y) => x.grit - y.grit)[0];
      const who = downed ?? low;
      if (who) { h.ember--; heal(who, rollDice(rng, 2, 6) + h.d.attrs.spirit); return; }
    }

    const target = pickTarget(h);
    if (!target) return;
    if (target.swarm && target.minions > 1 && h.ember >= 1) {
      if (has(h, 'shatter')) { h.ember--; areaAttack(h, target, h.d.attack.toHit, true); return; }
      if (has(h, 'volley')) { h.ember--; areaAttack(h, target, h.d.attack.toHit, false); return; }
    }
    heroAttack(h, target, true);
  }

  function foeAttack(f: Foe) {
    const targets = targetable();
    if (!targets.length) return;
    let h = targets[Math.floor(rng() * targets.length)];
    let plunders = 0;
    // Bulwark: the Anchor takes the hit for a less armored ally, and dodges with a Plunder.
    const anchor = targets.find((o) => o !== h && o.reaction && has(o, 'bulwark'));
    if (anchor && anchor.d.dodge > h.d.dodge) { anchor.reaction = false; h = anchor; plunders++; }
    let dmg = f.damage;
    if (f.swarm && f.b.traits.some((t) => /lowers the swarm's damage by 1/.test(t))) dmg -= f.startMinions - f.minions;
    if (f.key === 'skiphound' && foes.some((o) => o !== f && o.key === 'skiphound' && o.grit > 0)) dmg += 2;
    if (f.b.tags.includes('raider') && foes.some((o) => o.key === 'paper-admiral' && o.grit > 0 && o !== f)) dmg += 1;
    const res = dodge(h, f.b.attackDc, plunders);
    if (res === 'strong' || res === 'triumph') {
      if (has(h, 'riposte')) damageFoe(f, roll(rng, h.d.attack.die), false, false);
      return;
    }
    if (res === 'avoid') return;
    if (res === 'half') dmg = Math.floor(dmg / 2);
    if (has(h, 'rollingWithIt') && h.reaction && dmg > 0) { h.reaction = false; dmg = Math.max(0, dmg - h.d.attrs.might); }
    damageHero(h, dmg);
  }

  /** A foe's Dread ability, once on its turn, if the GM pays (gm-guide §3). */
  function foeDread(f: Foe) {
    const pick = () => { const t = targetable(); return t[Math.floor(rng() * t.length)]; };
    switch (f.key) {
      case 'grubbin': { // Scald Pot: every hero in a zone (two of them, here) dodges vs DC 12 or is Aflame
        if (!targetable().length || !spendDread('Scald Pot', 1, false)) return;
        const zone = [...targetable()].sort(() => rng() - 0.5).slice(0, 2);
        for (const h of zone) { const r = dodge(h, 12); if (r === 'half' || r === 'full' || r === 'critical') h.aflame = true; }
        return;
      }
      case 'mistmimic': { // Dread Wail: every hero rolls Will vs DC 12 or is Frightened
        if (heroes.every((h) => h.frightened || h.down || h.dead) || !spendDread('Dread Wail', 1, false)) return;
        for (const h of targetable()) {
          const d20 = roll(rng, 20);
          if (d20 === 1) fumbleDread(dread, tally);
          if (d20 !== 20 && d20 + h.d.attrs.spirit + plunderRoll(rng, -h.perils.spirit) < (f.b.willDc ?? 12)) h.frightened = true;
        }
        return;
      }
      case 'drift-raider': { // Salt Spray: dodge vs DC 12 or a Peril on the next Test
        const h = pick();
        if (!h || !spendDread('Salt Spray', 1, false)) return;
        const r = dodge(h, 12);
        if (r === 'half' || r === 'full' || r === 'critical') h.nextTestPeril++;
        return;
      }
      case 'pocketwarden': { // Pocket a hero: dodge vs DC 13 or go in. One at a time.
        if (heroes.some((h) => h.pocketed) || targetable().length < 2) return;
        const h = pick();
        if (!h || !spendDread('Pocket a hero', 2, true)) return;
        const r = dodge(h, 13);
        if (r === 'half' || r === 'full' || r === 'critical') h.pocketed = true;
        return;
      }
    }
  }

  function foeTurn(group: string) {
    for (const f of foes.filter((x) => x.key === group && x.grit > 0)) {
      if (over()) return;
      foeDread(f);
      for (let i = 0; i < f.attacks; i++) { if (!over()) foeAttack(f); }
    }
  }

  let round = 0;
  let reinforced = false;
  while (!over() && round < MAX_ROUNDS) {
    round++;
    for (const r of reinforcements) {
      if (r.round === round) { placeGroup(r.foe); sortOrder(); reinforced = true; }
    }
    for (const h of heroes) { h.reaction = true; h.openingUsed = false; }
    for (const slot of [...order]) {
      if (over()) break;
      if (slot.hero) heroTurn(slot.hero);
      else foeTurn(slot.group!);
    }
    // 3 Dread: a Boss takes one extra turn at the end of the round (§6.8).
    const boss = alive().find((f) => f.boss);
    if (boss && !over() && spendDread('Boss extra turn', 3, true)) foeTurn(boss.key);
  }

  // Damage taken, counting a Wound as a full Grit bar, so near-misses show even when nobody is Wounded.
  for (const h of heroes) {
    const s0 = start.get(h)!;
    if (s0.dead) continue;
    tally.gritMax += h.d.grit;
    tally.gritLost += Math.max(0, s0.grit - h.grit) + (h.wounds - s0.wounds) * h.d.grit;
  }
  for (const h of heroes) h.pocketed = false;
  return { win: alive().length === 0, rounds: round, tally, reinforced };
}
