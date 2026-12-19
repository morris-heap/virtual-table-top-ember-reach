// The shared /data guard's tests (locked rule 2026-12-18, VTTER-256). Run with `npm test` in tools/gameset-guard/.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { addedKeys, checkedKeys, checkData, grownDataKeys, keyPaths, prunedDataKeys, sharedData, sharedKeys } from './data-keys.mjs'

/** A made-up repo, so the tests don't move when the real /data does. */
function fakeRepo(files) {
  const root = mkdtempSync(join(tmpdir(), 'data-keys-'))
  for (const [rel, value] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true })
    writeFileSync(join(root, rel), typeof value === 'string' ? value : JSON.stringify(value))
  }
  return root
}

test('key paths reach every depth, list rows included, and skip notes', () => {
  const value = { $comment: 'x', a: { b: 1, $note: 'y', c: [{ d: 1 }, { e: 2 }] }, f: ['g', 'h'], i: null }
  assert.deepEqual([...keyPaths(value)].sort(), ['a', 'a.b', 'a.c', 'a.c[].d', 'a.c[].e', 'f', 'i'])
  assert.deepEqual([...keyPaths([{ a: 1 }])], ['[].a'], 'a file that is a list')
})

test('shared data is a .json directly in data/, not a GameSet file, an adventure or a product file', () => {
  assert.ok(sharedData('data/core.json'))
  assert.ok(sharedData('data\\game.json'))
  assert.ok(!sharedData('data/gamesets/emberreach/turns.json'))
  assert.ok(!sharedData('data/adventures/cave.json'))
  assert.ok(!sharedData('data/app.json'))
  assert.ok(!sharedData('data/notes.md'))
  assert.ok(!sharedData('app/data/core.json'))
})

test('a new key in a shared file fails at any depth; a changed value does not', () => {
  const baseline = { 'core.json': ['dice', 'dice.size'] }
  assert.deepEqual(addedKeys('core.json', JSON.stringify({ dice: { size: 12 } }), baseline), [])
  assert.deepEqual(addedKeys('core.json', JSON.stringify({ dice: { size: 20, chips: 3 }, dread: 1 }), baseline), ['dice.chips', 'dread'])
  assert.deepEqual(addedKeys('core.json', '{ not json', baseline), [], 'half-written text adds nothing')
})

test("a mixed file's product limits may gain keys; the rest of it may not", () => {
  const value = { limits: { maxScenes: 1, maxChapters: 9 }, enemyTiers: ['a'] }
  assert.deepEqual(checkedKeys('adventure.json', value), ['enemyTiers', 'limits'])
  assert.deepEqual(addedKeys('adventure.json', JSON.stringify(value), { 'adventure.json': ['limits', 'enemyTiers'] }), [])
  assert.deepEqual(addedKeys('core.json', JSON.stringify({ limits: { x: 1 } }), { 'core.json': ['limits'] }), ['limits.x'], 'only in the files listed')
})

test('the check: new keys and new shared files fail, product files and GameSet folders never do', () => {
  const root = fakeRepo({
    'data/core.json': { dice: { size: 20, chips: 3 } },
    'data/extra.json': { turns: 1 },
    'data/app.json': { name: 'x', anything: 1 },
    'data/gamesets/testset/turns.json': { brandNew: 1 },
  })
  const r = checkData(root, { 'core.json': ['dice', 'dice.size'] })
  assert.deepEqual(r.added, [{ file: 'core.json', keys: ['dice.chips'] }, { file: 'extra.json', keys: ['turns'] }])
  assert.deepEqual(r.stale, [])
})

test('the list only shrinks: a key or file that is gone is stale, and prune drops it without adding', () => {
  const root = fakeRepo({ 'data/core.json': { dice: { size: 20, more: 1 } } })
  const baseline = { 'core.json': ['dice', 'dice.size', 'dread'], 'gone.json': ['x'] }
  const r = checkData(root, baseline)
  assert.deepEqual(r.stale, [{ file: 'core.json', keys: ['dread'], gone: false }, { file: 'gone.json', keys: ['x'], gone: true }])
  assert.deepEqual(prunedDataKeys(root, baseline), { 'core.json': ['dice', 'dice.size'] }, 'dice.more stays out')
  assert.deepEqual(grownDataKeys({ 'core.json': ['dice', 'dread'] }, { 'core.json': ['dice'] }), [{ file: 'core.json', keys: ['dread'] }])
  assert.deepEqual(grownDataKeys({ 'core.json': ['dice'] }, { 'core.json': ['dice', 'dread'] }), [])
})

test("this repo's shared data matches data-keys.json", () => {
  const r = checkData()
  assert.deepEqual(r.added, [], 'a shared data file gained a key: put game data in data/gamesets/<id>/')
  assert.deepEqual(r.stale, [], 'data-keys.json lists keys no file holds: run npm run prune')
  assert.ok(Object.keys(sharedKeys()).includes('core.json'))
})
