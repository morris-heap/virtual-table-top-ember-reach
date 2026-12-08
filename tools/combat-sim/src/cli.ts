// Emberreach combat simulator. Run from tools/combat-sim: `npm run sim -- --help`.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { makeRng, VARIANTS, BASE, customRules, attackOdds, dodgeOdds, type Rules, type AttackResult } from './rules.ts';
import { runFight, newTally, type HeroData, type BeastData, type EncounterFoe, type Tally, type FightOptions } from './sim.ts';
import { runAdventure, type Adventure } from './adventure.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

const HELP = `Emberreach combat simulator

  npm run sim -- [options]

  --runs N          fights per encounter and variant (default 2000)
  --seed N          random seed (default 1)
  --party a,b,c,d   hero ids from heroes.v0.30.json (default bram,vesh,tally,tamsin)
  --variants a,b    rule variants (default v0.30,no-glancing,no-glancing-def2,no-glancing-def2-grit80)
                    known: ${Object.keys(VARIANTS).join(', ')}
  --custom "k=v,…"  add a variant on top of v0.30, e.g. "glancingAttacks=false,defenseBonus=1"
  --encounters a,b  encounter ids from encounters.json (default all)
  --heat plunder|none   how heroes spend Heat (default plunder: 1 Heat for a Plunder on each attack)
  --dread spend|none    whether the GM spends Dread (default spend). The pool starts at the number of heroes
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
const fightOpts: FightOptions = { heatPolicy, dreadPolicy, dreadReserve: 0 };
const allHeroes: HeroData[] = readJson(resolve(root, 'heroes.v0.30.json')).heroes;
const bestiaryList: BeastData[] = readJson(resolve(root, '../../data/bestiary.json')).enemies;
const bestiary = new Map(bestiaryList.map((b) => [b.id, b]));
const encFile = readJson(resolve(root, 'encounters.json'));
const allEncounters: { id: string; name: string; foes: EncounterFoe[] }[] = encFile.encounters;
const allAdventures: Adventure[] = encFile.adventures ?? [];
const advIds = opt('adventures', '');
const adventures = advIds === 'none' ? [] : advIds ? allAdventures.filter((a) => advIds.split(',').includes(a.id)) : allAdventures;

const partyIds = opt('party', 'bram,vesh,tally,tamsin').split(',');
const party = partyIds.map((id) => {
  const h = allHeroes.find((x) => x.id === id);
  if (!h) throw new Error(`No hero "${id}". Known: ${allHeroes.map((x) => x.id).join(', ')}`);
  return h;
});
const variants: Rules[] = opt('variants', 'v0.30,no-glancing,no-glancing-def2,no-glancing-def2-grit80').split(',').map((v) => {
  const r = VARIANTS[v];
  if (!r) throw new Error(`No variant "${v}". Known: ${Object.keys(VARIANTS).join(', ')}`);
  return r;
});
const custom = opt('custom', '');
if (custom) variants.push(customRules(BASE, custom));
const encIds = opt('encounters', '');
const encounters = encIds ? allEncounters.filter((e) => encIds.split(',').includes(e.id)) : allEncounters;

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

out(`# Emberreach combat simulation`);
out();
out(`Party: ${party.map((h) => `${h.name} (${h.calling})`).join(', ')}. ${runs} fights per encounter and variant, seed ${seed}, Heat policy "${heatPolicy}", Dread policy "${dreadPolicy}" (the GM starts each fight or adventure with ${party.length} Dread).`);
out();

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
    const ph = (perHero[r.name] ??= {});
    for (const [id, counts] of Object.entries(tally.heroAttacksByHero)) {
      const acc = (ph[id] ??= { fumble: 0, miss: 0, glancing: 0, hit: 0, strong: 0, triumph: 0 });
      for (const k of Object.keys(counts) as AttackResult[]) acc[k] += counts[k];
    }
  });
  table(['Variant', 'Win', 'Rounds', 'Hero attacks land', 'Strong', 'Foe attacks land', 'Party Grit lost', 'Wounds', 'Downs', 'Deaths', 'Heat stoked', 'Heat wasted', 'Dread spent'], rows);
}

// 3. Adventures: the same party through every scene.
const encounterMap = new Map(allEncounters.map((e) => [e.id, e.foes]));
const sceneName = (s: Adventure['scenes'][number]) => (s.kind === 'fight' ? s.encounter : s.kind === 'rest' ? 'short rest' : s.name);
if (adventures.length) {
  out(`## Adventures`);
  out();
  out(`The same party plays every scene in order. Grit, Ember and Wounds carry over, Heat empties each scene, and the GM's Dread lasts the whole run. The GM keeps ${reserve} Dread back for the last fight. A short rest recovers half your Grit and Ember; Wounds stay.`);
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
