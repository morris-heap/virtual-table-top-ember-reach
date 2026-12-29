// Emberreach combat simulator. Run from tools/combat-sim: `npm run sim -- --help`.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { makeRng, VARIANTS, BASE, V032, V035, V049, V050, customRules, attackOdds, dodgeOdds, type Rules, type AttackResult } from './rules.ts';
import { runFight, newTally, atLevel, type HeroData, type BeastData, type EncounterFoe, type Tally, type FightOptions, type BetPolicy, type GamblePolicy } from './sim.ts';
import { runAdventure, type Adventure } from './adventure.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

const HELP = `Emberreach combat simulator

  npm run sim -- [options]

  --runs N          fights per encounter and variant (default 2000)
  --seed N          random seed (default 1)
  --party a,b,c,d   hero ids from heroes.v0.30.json (default bram,vesh,tally,tamsin)
  --level N         grow the party to this level by core rules §9, without new talents or spells (default 1)
  --variants a,b    rule variants (default v0.50,v0.50-dice,v0.49,v0.35,v0.32,v0.30)
                    known: ${Object.keys(VARIANTS).join(', ')}
  --ruleset v0.50|v0.49|v0.35|v0.32|v0.30  the base --custom builds on (default v0.50)
  --custom "k=v,…"  add a variant on top of --ruleset, e.g. "glancingAttacks=false,defenseBonus=1" or "gmStyle=dice"
  --foes "id.k=v,…" change bestiary foes for this run (grit, defense, attackDc, resolve, willDc, damage),
                    e.g. "grubbin.grit=12,pocketwarden.damage=2d8+2". Damage takes dice or a flat number
  --encounters a,b  encounter ids from encounters.json (default all but its other Bosses: queen, unraveler, sore-loser)
  --heat plunder|none   v0.30: how heroes spend Heat (default plunder: 1 Heat for a Plunder on each attack)
  --bets never|big|every  v0.31: how heroes bet chips (default big; see src/sim.ts FightOptions)
  --gambles white|red|all  what the GM gambles on Boss and Elite attacks (default white; see src/sim.ts FightOptions)
  --targeting random|focus  foes attack a random hero, or the one with the least Grit plus Wounds left (default random)
  --dread spend|none    whether the GM spends Dread (default spend). It starts at two chips for each hero
                    (v0.35: one for every two heroes; before that, at the number of heroes)
  --awards N        v0.35: random chips the GM awards themselves, on top of that draw (default 0)
  --crew never|early  v0.35: the crew goes all in together on a Boss as soon as everyone holds 3 chips (default never)
  --spends none|guard|attack  v0.49: what else heroes spend chips on, their blues guarding or attacking (default none; see src/sim.ts FightOptions)
  --whites gamble|spend  whether a white on a Boss is gambled, or spent on a hit (default gamble)
  --study N         how many heroes study a tough Boss until they know its counter (default 1; before v0.50 there is nothing to study for)
  --reserve N       Dread the GM keeps back for an adventure's last fight (default 3)
  --adventures a,b  adventure ids from encounters.json (default all; none to skip)
  --out FILE        also write the report to FILE
`;

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) { console.log(HELP); process.exit(0); }
const opt = (name: string, def: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };

const runs = Number(opt('runs', '2000'));
const seed = Number(opt('seed', '1'));
const heatPolicy = opt('heat', 'plunder') as 'plunder' | 'none';
const dreadPolicy = opt('dread', 'spend') as 'spend' | 'none';
const reserve = Number(opt('reserve', '3'));
const bets = opt('bets', 'big') as BetPolicy;
const gambles = opt('gambles', 'white') as GamblePolicy;
const gmAwards = Number(opt('awards', '0'));
const spends = opt('spends', 'none') as 'none' | 'guard' | 'attack';
const whites = opt('whites', 'gamble') as 'gamble' | 'spend';
const crewAllIn = opt('crew', 'never') as 'never' | 'early';
const targeting = opt('targeting', 'random') as 'random' | 'focus';
const fightOpts: FightOptions = { heatPolicy, dreadPolicy, dreadReserve: 0, bets, gambles, gmAwards, crewAllIn, targeting, spends, whites, study: Number(opt('study', '1')) };
const allHeroes: HeroData[] = readJson(resolve(root, 'heroes.v0.30.json')).heroes;
const bestiaryList: BeastData[] = readJson(resolve(root, '../../data/bestiary.json')).enemies;
const bestiary = new Map(bestiaryList.map((b) => [b.id, b]));
const foePatch = opt('foes', '');
for (const part of foePatch.split(',').map((s) => s.trim()).filter(Boolean)) {
  const m = /^([\w-]+)\.(\w+)=(.+)$/.exec(part);
  if (!m) throw new Error(`Bad --foes entry "${part}": use id.field=value`);
  const [, id, field, value] = m;
  const b = bestiary.get(id);
  if (!b) throw new Error(`No foe "${id}" in the bestiary`);
  if (!['grit', 'defense', 'attackDc', 'resolve', 'willDc', 'damage'].includes(field)) throw new Error(`Can't change "${field}"`);
  bestiary.set(id, { ...b, [field]: field === 'damage' ? value : Number(value) });
}
const encFile = readJson(resolve(root, 'encounters.json'));
const allEncounters: { id: string; name: string; foes: EncounterFoe[] }[] = encFile.encounters;
const allAdventures: Adventure[] = encFile.adventures ?? [];
const advIds = opt('adventures', '');
const adventures = advIds === 'none' ? [] : advIds ? allAdventures.filter((a) => advIds.split(',').includes(a.id)) : allAdventures;

const level = Number(opt('level', '1'));
const partyIds = opt('party', 'bram,vesh,tally,tamsin').split(',');
const party = partyIds.map((id) => {
  const h = allHeroes.find((x) => x.id === id);
  if (!h) throw new Error(`No hero "${id}". Known: ${allHeroes.map((x) => x.id).join(', ')}`);
  return atLevel(h, level);
});
const variants: Rules[] = opt('variants', 'v0.50,v0.50-dice,v0.49,v0.35,v0.32,v0.30').split(',').filter(Boolean).map((v) => {
  const r = VARIANTS[v];
  if (!r) throw new Error(`No variant "${v}". Known: ${Object.keys(VARIANTS).join(', ')}`);
  return r;
});
const custom = opt('custom', '');
const rulesetBase = ({ 'v0.30': BASE, 'v0.32': V032, 'v0.35': V035, 'v0.49': V049 } as Record<string, Rules>)[opt('ruleset', 'v0.50')] ?? V050;
if (custom) variants.push(customRules(rulesetBase, custom));
if (!variants.length) throw new Error('No variants to run');
const encIds = opt('encounters', '');
const encounters = encIds ? [...allEncounters, ...(encFile.bosses ?? [])].filter((e) => encIds.split(',').includes(e.id)) : allEncounters;

const sumSpent = (t: Tally) => Object.values(t.dreadSpent).reduce((s, n) => s + n, 0);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const fix = (x: number, d = 1) => x.toFixed(d);
const lines: string[] = [];
const out = (s = '') => lines.push(s);
const table = (head: string[], rows: (string | number)[][]) => {
  out(`| ${head.join(' | ')} |`);
  out(`|${head.map((_, i) => (i === 0 ? '---' : '---:')).join('|')}|`);
  for (const r of rows) out(`| ${r.join(' | ')} |`);
  out();
};

/** The v0.31 numbers behind VTTER-202's open questions, per round unless it says otherwise. */
const CARD_HEAD = ['Variant', 'Cards a hero', 'Combos', 'Rounds with a pair', 'Interrupts', 'Boss attacks', 'Boss extra turns', 'Foe crits', 'Downs from a crit', 'Hits for half a hero\'s Grit', 'Aces stuns', 'Aces shields', 'Ace steals', 'Upends', 'Bets', 'Chips lost a bet', 'Dread from bets', 'Chips at end'];
function cardRow(name: string, t: Tally): (string | number)[] {
  const c = t.cards; const ch = t.chips;
  const per = (n: number, d: number, digits = 2) => (d ? fix(n / d, digits) : '–');
  return [
    name, per(c.heroCards, c.heroHands), per(c.combos, c.rounds), pct(c.rounds ? c.pairRounds / c.rounds : 0),
    per(c.interrupts, c.rounds), per(c.bossAttacks, c.bossRounds, 1), per(c.bossExtraTurns, c.bossRounds),
    per(c.foeCrits, c.foeAttacks), c.downs ? pct(c.downsByCrit / c.downs) : '–', per(c.bigHits, c.foeAttacks, 3),
    per(c.aceStuns, runs), per(c.aceShieldSaves, runs), per(c.aceSteals, runs), per(c.upends, runs),
    per(ch.bets, runs, 1), per(ch.chipsLostToBets, ch.bets), per(ch.dreadFromBets, runs, 1), per(c.chipsAtEnd, c.heroesAtEnd, 1),
  ];
}

/** VTTER-371: finding and using a tough Boss's counter. */
function toughRow(name: string, t: Tally): (string | number)[] {
  const c = t.cards;
  const per = (n: number, d: number, digits = 1) => (d ? fix(n / d, digits) : '–');
  return [name, per(c.studies, runs), pct(c.found / runs), per(c.foundRounds, c.found), pct(c.opened / runs), per(c.openedRounds, c.opened),
    per(c.phase2Rounds, c.phase2s), per(c.shrugged, runs, 0), per(c.bossAttacks, c.bossRounds)];
}

/** VTTER-369: Heat against Dread, and what chips were spent on. */
function chipRow(name: string, t: Tally): (string | number)[] {
  const c = t.chips; const n = c.looks || 1;
  const spent = Object.entries(c.spent).map(([k, v]) => `${k} ${fix(v / runs, 2)}`).join(', ') || 'nothing';
  return [name, fix(c.heatSum / n), fix(c.dreadSum / n), pct(c.dreadAhead / n), pct(c.close / n), spent];
}

out(`# Emberreach combat simulation${level > 1 ? ` at level ${level}` : ''}`);
out();
out(`Party: ${party.map((h) => `${h.name} (${h.calling})`).join(', ')}. ${runs} fights per encounter and variant, seed ${seed}, Dread policy "${dreadPolicy}" (the GM starts each fight or adventure with ${2 * party.length + gmAwards} random chips, ${Math.ceil(party.length / 2) + gmAwards} in v0.35, or ${party.length} Dread before that), foes target "${targeting}". v0.30: Heat policy "${heatPolicy}". v0.31: betting policy "${bets}", GM gambles "${gambles}". v0.35: crew all in "${crewAllIn}". v0.49: heroes spend chips "${spends}", whites on a Boss "${whites}", ${fightOpts.study} studying a tough Boss.`);
out();
if (foePatch) { out(`Foe changes for this run: \`${foePatch}\`.`); out(); }

// 1. Exact odds, no Plunder or Peril.
out(`## Exact odds at level 1 (no Plunder or Peril)`);
out();
out(`Hero attacks vs a standard foe (Defense 12 + the variant's bonus), and dodges vs Attack DC 12.`);
out();
for (const r of variants) {
  out(`### ${r.name}`);
  out();
  const dc = 12 + r.defenseBonus;
  table(['Hero', 'To hit', `Clean hit vs ${dc}`, 'Glancing', 'Any damage', 'Strong', 'Dodge', 'Avoid', 'Half', 'Full'],
    allHeroes.map((h) => {
      const o = attackOdds(h.attack.toHit, dc, r, !!h.attack.spell);
      const d = dodgeOdds(h.dodge + r.dodgeBonus, 12 + r.attackDcBonus, r);
      const clean = o.hit + o.strong + o.triumph;
      return [h.name, `+${h.attack.toHit}`, pct(clean), pct(o.glancing), pct(clean + o.glancing), pct(o.strong + o.triumph),
        `+${h.dodge}`, pct(d.avoid + d.strong + d.triumph), pct(d.half), pct(d.full + d.critical)];
    }));
}

// 2. Simulated fights.
out(`## Simulated fights`);
out();
const perHero: Record<string, Record<string, Record<AttackResult, number>>> = {};
for (const enc of encounters) {
  out(`### ${enc.name}`);
  out();
  out(enc.foes.map((f) => `${f.count} × ${bestiary.get(f.id)?.name ?? f.id}${f.swarm ? ` (swarm of ${f.swarm})` : ''}`).join(', '));
  out();
  const rows: (string | number)[][] = [];
  const cardRows: (string | number)[][] = [];
  const chipRows: (string | number)[][] = [];
  const toughRows: (string | number)[][] = [];
  variants.forEach((r, vi) => {
    const rng = makeRng(seed * 1000 + vi);
    const tally: Tally = newTally();
    let wins = 0; let rounds = 0; let winRounds = 0;
    for (let i = 0; i < runs; i++) {
      const res = runFight(party, enc.foes, bestiary, r, rng, fightOpts, tally);
      rounds += res.rounds;
      if (res.win) { wins++; winRounds += res.rounds; }
    }
    const a = tally.attacks;
    const swings = Object.values(a).reduce((s, n) => s + n, 0);
    const d = tally.dodges;
    const dodges = Object.values(d).reduce((s, n) => s + n, 0);
    rows.push([
      r.name, pct(wins / runs), fix(wins ? winRounds / wins : rounds / runs),
      pct((a.hit + a.strong + a.triumph + a.glancing) / swings), pct((a.strong + a.triumph) / swings),
      pct((d.half + d.full + d.critical) / dodges), pct(tally.gritLost / tally.gritMax),
      fix(tally.wounds / runs), fix(tally.downs / runs, 2), fix(tally.deaths / runs, 2),
      fix(tally.heatStoked / runs), fix(tally.heatWasted / runs), fix(sumSpent(tally) / runs),
    ]);
    if (r.ruleset === 'v0.31') cardRows.push(cardRow(r.name, tally));
    if (r.dreadChips) chipRows.push(chipRow(r.name, tally));
    if (r.bossTough < 1 && tally.cards.bossRounds) toughRows.push(toughRow(r.name, tally));
    const ph = (perHero[r.name] ??= {});
    for (const [id, counts] of Object.entries(tally.heroAttacksByHero)) {
      const acc = (ph[id] ??= { fumble: 0, miss: 0, glancing: 0, hit: 0, strong: 0, triumph: 0 });
      for (const k of Object.keys(counts) as AttackResult[]) acc[k] += counts[k];
    }
  });
  table(['Variant', 'Win', 'Rounds', 'Hero attacks land', 'Strong', 'Foe attacks land', 'Party Grit lost', 'Wounds', 'Downs', 'Deaths', 'Heat stoked', 'Heat wasted', 'Dread spent'], rows);
  if (chipRows.length) { out('Heat against Dread, in chips, as each round starts:'); out(); table(['Variant', 'Heat', 'Dread', 'Dread ahead', 'Within 2', 'Spent a fight'], chipRows); }
  if (toughRows.length) { out('A Boss that takes less until its counter is used:'); out(); table(['Variant', 'Study Actions', 'Counter found', 'In round', 'Counter used', 'In round', 'Phase 2 rounds', 'Damage shrugged off', 'Boss attacks a round'], toughRows); }
  if (cardRows.length) { out('Cards and chips (v0.31):'); out(); table(CARD_HEAD, cardRows); }
}

// 3. Adventures: the same party through every scene.
const encounterMap = new Map(allEncounters.map((e) => [e.id, e.foes]));
const sceneName = (s: Adventure['scenes'][number]) => (s.kind === 'fight' ? s.encounter : s.kind === 'rest' ? 'short rest' : s.name);
if (adventures.length) {
  out(`## Adventures`);
  out();
  out(`The same party plays every scene in order. Grit, Ember and Wounds carry over, and the GM's Dread lasts the whole run. In v0.30 Heat empties each scene; in v0.31 each hero's chips carry over, from one session draw at the start. The GM keeps ${reserve} Dread back for the last fight. A short rest recovers half your Grit and Ember; Wounds stay.`);
  out();
}
for (const adv of adventures) {
  out(`### ${adv.name}`);
  out();
  out(adv.scenes.map(sceneName).join(' → '));
  out();
  const rows: (string | number)[][] = [];
  const spendRows: string[] = [];
  variants.forEach((r, vi) => {
    const rng = makeRng(seed * 7919 + vi);
    const tally: Tally = newTally();
    let complete = 0; let deaths = 0; let sealed = 0; let reformed = 0; let bossRounds = 0;
    let reached = 0; let grit = 0; let wounds = 0; let dreadAt = 0;
    const lostAt: Record<string, number> = {};
    for (let i = 0; i < runs; i++) {
      const res = runAdventure(party, adv, encounterMap, bestiary, r, rng, { ...fightOpts, dreadReserve: reserve }, tally);
      deaths += res.deaths;
      if (res.sealed) sealed++;
      if (res.reformed) reformed++;
      if (res.atLastFight) { reached++; grit += res.atLastFight.gritPct; wounds += res.atLastFight.wounds; dreadAt += res.atLastFight.dread; }
      if (res.complete) { complete++; bossRounds += res.bossRounds; } else {
        const k = sceneName(adv.scenes[res.lostAt]);
        lostAt[k] = (lostAt[k] ?? 0) + 1;
      }
    }
    const lost = Object.entries(lostAt).map(([k, n]) => `${k} ${pct(n / runs)}`).join(', ') || 'none';
    rows.push([r.name, pct(complete / runs), lost, fix(deaths / runs, 2), pct(reached ? grit / reached : 0),
      fix(reached ? wounds / reached : 0), fix(reached ? dreadAt / reached : 0), pct(sealed / runs), pct(reformed / runs),
      fix(complete ? bossRounds / complete : 0)]);
    const spent = Object.entries(tally.dreadSpent).map(([k, n]) => `${k} ${fix(n / runs)}`).join(', ') || 'none';
    spendRows.push(`${r.name}: ${spent}; gained ${fix(tally.dreadGained / runs)} from Natural 1s and Successes at a cost`);
  });
  table(['Variant', 'Complete', 'Lost in', 'Deaths', 'Grit at boss', 'Wounds at boss', 'Dread at boss', 'Leak sealed', 'Mistmimic back', 'Boss rounds'], rows);
  out('Dread spent per run:');
  out();
  for (const s of spendRows) out(`- ${s}`);
  out();
}

// 4. Measured attack results per hero, all encounters together (Plunders and Perils included).
out(`## Measured hero attacks, all fights`);
out();
for (const r of variants) {
  out(`### ${r.name}`);
  out();
  const ph = perHero[r.name] ?? {};
  table(['Hero', 'Attacks', 'Miss', 'Glancing', 'Hit', 'Strong'], party.map((h) => {
    const c = ph[h.id] ?? { fumble: 0, miss: 0, glancing: 0, hit: 0, strong: 0, triumph: 0 };
    const n = Object.values(c).reduce((s, x) => s + x, 0) || 1;
    return [h.name, n, pct((c.miss + c.fumble) / n), pct(c.glancing / n), pct(c.hit / n), pct((c.strong + c.triumph) / n)];
  }));
}

out(`Adventures: "Grit at boss", "Wounds at boss" and "Dread at boss" are the state as the last fight begins, among runs that reach it; "Deaths" are heroes dead by the end of the run. Single fights: rounds are averaged over won fights. Wounds, Downs, Deaths and Heat are per fight. A fight is lost when every hero is Down; Deaths count heroes who die while the rest fight on. "Foe attacks land" counts half and full damage. "Party Grit lost" is damage taken over the party's total Grit, with each Wound counted as a full bar of Grit.`);

const report = lines.join('\n');
console.log(report);
const file = opt('out', '');
if (file) writeFileSync(file, report + '\n');
