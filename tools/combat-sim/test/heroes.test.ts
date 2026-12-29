// heroes.v0.30.json must match the hero pages in playtest/v0.32/heroes.md (CLAUDE.md). This reads the pages' tables.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type HeroData, ATTRS } from '../src/sim.ts';

const load = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const heroes: HeroData[] = JSON.parse(load('../heroes.v0.30.json')).heroes;
const md = load('../../../playtest/v0.32/heroes.md');

/** "+4", "−1" (a real minus sign), "0" → a number. */
const num = (s: string) => Number(s.trim().replace('−', '-').replace('+', ''));
const cells = (line: string) => line.split('|').slice(1, -1).map((c) => c.trim());

/** Each "## Name — Calling" section of the page. */
function sections(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of md.split(/\r?\n/)) {
    const m = /^## (.+?) — (.+)$/.exec(line);
    if (m) { current = []; out.set(m[1].trim(), current); continue; }
    if (/^## /.test(line)) current = null;
    current?.push(line);
  }
  return out;
}

/** The value row under a table whose header starts with `first`. */
function row(lines: string[], first: string): Record<string, string> {
  const i = lines.findIndex((l) => l.startsWith(`| ${first} |`));
  assert.ok(i >= 0, `no table starting "${first}"`);
  const head = cells(lines[i]);
  const values = cells(lines[i + 2]);
  return Object.fromEntries(head.map((h, j) => [h, values[j]]));
}

const pages = sections();

test('every simulator hero has a page in the playtest packet', () => {
  for (const h of heroes) assert.ok(pages.has(h.name), h.name);
});

for (const h of heroes) {
  test(`${h.name} matches playtest/v0.32/heroes.md`, () => {
    const lines = pages.get(h.name)!;
    const attrs = row(lines, 'Might');
    for (const a of ATTRS) assert.equal(num(attrs[a[0].toUpperCase() + a.slice(1)]), h.attrs[a], a);
    const stats = row(lines, 'Grit');
    assert.equal(num(stats.Grit), h.grit, 'Grit');
    assert.equal(num(stats.Ember), h.ember, 'Ember');
    assert.equal(num(stats.Dodge), h.dodge, 'Dodge');
    assert.equal(num(stats['Wound slots']), h.woundSlots, 'Wound slots');
    const attack = lines.find((l) => cells(l)[0] === h.attack.name);
    assert.ok(attack, `no attack row "${h.attack.name}"`);
    assert.equal(num(cells(attack)[1]), h.attack.toHit, 'to hit');
    const skills = lines.find((l) => l.startsWith('**Skills:**')) ?? '';
    for (const [id, rank] of Object.entries(h.skills ?? {})) {
      const m = new RegExp(`\\b${id} (\\d)`, 'i').exec(skills);
      assert.equal(rank, m ? Number(m[1]) : 0, id);
    }
  });
}
