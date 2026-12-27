// The GameSet guard's own tests (VTTER-249). Run with `npm test` in tools/gameset-guard/.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { check, commonIn, dataIn, gameIds, gameSets, gameWords, idsIn, inScope, offences, wordsIn } from './guard.mjs'
import { readFileSync } from 'node:fs'
import { gather, latestVersion, SECTIONS, unpublished } from './sections.mjs'
import { build, buildBuiltInMaps, buildBuiltIns, buildFights, builtInMapsText, builtInsText, fightsText, text, upToDate } from './shipped.mjs'

/** A made-up repo with one made-up GameSet, so the tests don't move when a real one does. */
function fakeRepo(files, allow = {}) {
  const root = mkdtempSync(join(tmpdir(), 'guard-'))
  const put = (rel, text) => {
    mkdirSync(join(root, rel, '..'), { recursive: true })
    writeFileSync(join(root, rel), typeof text === 'string' ? text : JSON.stringify(text))
  }
  put('data/gamesets/testset/glossary.json', {
    terms: ['Mojo', 'Kettle'], namesFrom: ['testset.json#roles'], common: ['Plain'], data: ['testset.json'],
  })
  put('data/gamesets/testset/character.json', { live: { properties: [{ id: 'armour', label: 'Armour plates' }, { id: 'plain', label: 'Plain' }] } })
  put('data/testset.json', { roles: [{ name: 'Sapper' }, { name: 'Plain' }] })
  for (const [rel, text] of Object.entries(files)) put(rel, text)
  return { root, allow }
}

test('a GameSet lists its words from its glossary, the /data lists it points at, and its character.json', () => {
  const { root } = fakeRepo({})
  const [g] = gameSets(root)
  assert.equal(g.id, 'testset')
  assert.deepEqual(g.words.sort(), ['Armour plates', 'Kettle', 'Mojo', 'Sapper', 'armour'].sort())
  assert.deepEqual(g.data, ['testset.json'])
  assert.ok(!gameWords(root).some((w) => w.word === 'Plain'), 'common words are skipped')
})

test('whole words in any case, in code only', () => {
  const words = ['Mojo', 'armour']
  assert.deepEqual(wordsIn('const x = character.mojo + 1', words), ['Mojo'])
  assert.deepEqual(wordsIn('label("ARMOUR")', words), ['armour'])
  assert.deepEqual(wordsIn('// mojo in a comment\n/* armour */ const y = 1', words), [])
  assert.deepEqual(wordsIn('const mojoish = armoured', words), [], 'not part of a longer word')
  assert.deepEqual(wordsIn('const url = "https://x.test/a" // mojo', words), [], 'a URL is not a comment, the tail is')
})

test("a GameSet's map ids count as a quoted string or after a dot, and nowhere else (VTTER-141)", () => {
  const ids = ['gate', 'deep-water']
  assert.deepEqual(idsIn("if (o.type === 'gate') x()", ids), ['gate'])
  assert.deepEqual(idsIn("props['deep-water'] ?? p.gate", ids), ids)
  assert.deepEqual(idsIn('const gate = openGate(gate)', ids), [], 'a plain name')
  assert.deepEqual(idsIn("const t = 'the gate is shut', u = x.gated", ids), [], 'inside a text or a longer name')
  assert.deepEqual(idsIn("// 'gate'", ids), [])
})

test('ids come from idsFrom; common skips one everywhere, commonIn only in the files it names (VTTER-141)', () => {
  const { root } = fakeRepo({
    'data/gamesets/testset/map.json': { id: 'testset', types: [{ id: 'gate', label: 'Gate' }, { id: 'wall' }, { id: 'floor' }], properties: [{ name: 'soggy' }] },
    'data/gamesets/testset/glossary.json': { terms: [], common: ['floor'], commonIn: { wall: ['app/src/dice.ts'] },
      idsFrom: ['gamesets/testset/map.json#types', 'gamesets/testset/map.json#properties'] },
    'app/src/dice.ts': "export const a = ['wall', 'floor', 'gate']",
    'app/src/map.ts': "export const b = ['wall', 'floor', x.soggy]",
  })
  assert.deepEqual(gameIds(root), ['gate', 'wall', 'soggy'])
  assert.deepEqual([...commonIn(root)], [['wall', ['app/src/dice.ts']]])
  assert.deepEqual(check(root, {}).offences, [
    { file: 'app/src/dice.ts', words: ['gate'], data: [] }, { file: 'app/src/map.ts', words: ['wall', 'soggy'], data: [] },
  ])
})

test("this repo's map words are guarded: types, properties and Entity types", () => {
  const ids = gameIds()
  for (const id of ['village', 'secret-door', 'impassable', 'deep-water', 'foe', 'npc', 'wildlife', 'factory', 'vehicle', 'frame']) assert.ok(ids.includes(id), id)
})

test('importing a game data file is caught', () => {
  assert.deepEqual(dataIn("import t from '../../data/testset.json'", ['testset.json']), ['testset.json'])
  assert.deepEqual(dataIn("import m from '../../data/map.json'", ['testset.json']), [])
})

test('shared code is in scope; tests, fixtures and the slice folder are not', () => {
  assert.ok(inScope('api/src/live.ts'))
  assert.ok(inScope('app/src/LiveTable.tsx'))
  assert.ok(inScope('tools/importer/src/run.ts'))
  assert.ok(!inScope('app/src/LiveTable.test.tsx'))
  assert.ok(!inScope('api/test/live.test.ts'))
  assert.ok(!inScope('app/src/slice/fissionbreak.ts'))
  assert.ok(!inScope('tools/combat-sim/src/cli.ts'))
  assert.ok(!inScope('app/src/index.css'))
})

test('new code that names a game fails; the allow-list covers only what it lists', () => {
  const { root } = fakeRepo({
    'api/src/new.ts': 'export const k = character.kettle',
    'api/src/old.ts': "import t from '../../data/testset.json'\nexport const m = t.mojo",
    'api/src/clean.ts': 'export const ok = 1',
  })
  const allow = { 'api/src/old.ts': { ticket: 'VTTER-1', words: ['Mojo'], data: ['testset.json'] } }
  const r = check(root, allow)
  assert.deepEqual(r.offences, [{ file: 'api/src/new.ts', words: ['Kettle'], data: [] }])
  assert.deepEqual(r.stale, [])
  assert.deepEqual(r.bad, [])
  assert.deepEqual(offences('api/src/old.ts', 'x.mojo + x.sapper', allow, ['Mojo', 'Sapper'], []).words, ['Sapper'])
})

test('the allow-list only shrinks: an entry the code no longer needs fails, and every entry needs a ticket', () => {
  const { root } = fakeRepo({ 'api/src/old.ts': 'export const m = 1' })
  const r = check(root, {
    'api/src/old.ts': { ticket: 'VTTER-1', words: ['Mojo'] },
    'api/src/gone.ts': { ticket: 'soon', words: ['Kettle'] },
  })
  assert.deepEqual(r.stale.map((s) => s.file).sort(), ['api/src/gone.ts', 'api/src/old.ts'])
  assert.deepEqual(r.bad, [{ file: 'api/src/gone.ts', why: 'needs a VTTER ticket' }])
})

test('this repo passes', () => {
  const r = check()
  assert.deepEqual(r.offences, [], 'shared code names a new game word: read it from the GameSet')
  assert.deepEqual(r.stale, [], 'allow.json lists what the code no longer needs: run npm run prune')
  assert.deepEqual(r.bad, [])
})

const ROLES = [{ name: 'Sapper' }, { name: 'Plain' }]

test('the sections named here are the ones the importer checks (VTTER-285)', () => {
  const schema = readFileSync(new URL('../importer/src/gameset/schema.ts', import.meta.url), 'utf8')
  const [, names] = /export const SECTIONS = \[([^\]]+)\]/.exec(schema)
  assert.deepEqual(names.split(',').map((n) => n.trim().replaceAll("'", '')), SECTIONS)
})

test('a GameSet is gathered from its settings files: pointers read at any depth, notes to the editor left out (VTTER-285)', () => {
  const { root } = fakeRepo({
    'data/gamesets/testset/map.json': { $comment: 'x', id: 'testset', label: 'Test', movement: 'testset.json#roles', properties: [] },
    'data/gamesets/testset/adventure.json': {
      $comment: 'see testset.json#roles',
      checks: { $note: 'x', skillLists: ['testset.json#roles', './extra.json#more'], default: { skill: 'Sapper' } },
    },
    'data/gamesets/testset/extra.json': { more: 'testset.json#roles' },
    'data/gamesets/testset/screen.json': { title: 'See rules.json#1 for more', lead: 'See testset.json for more' },
  })
  const { map, character, adventure, screen, ...rest } = gather(root, 'testset')
  assert.deepEqual(map, { label: 'Test', movement: ROLES, properties: [] }, 'the version says which GameSet it is')
  assert.equal(character.live.properties[0].id, 'armour')
  assert.deepEqual(adventure, { checks: { skillLists: [ROLES, ROLES], default: { skill: 'Sapper' } } })
  assert.deepEqual(screen, { title: 'See rules.json#1 for more', lead: 'See testset.json for more' }, 'a text is not a pointer')
  assert.deepEqual(rest, {}, 'glossary.json and extra.json are not sections')
})

test('gathering refuses a map whose id is not its folder, or a pointer that names nothing', () => {
  const gathers = (files) => () => gather(fakeRepo(files).root, 'testset')
  assert.throws(gathers({ 'data/gamesets/testset/map.json': { id: 'wrong' } }), /has id "wrong"/)
  assert.throws(gathers({ 'data/gamesets/testset/adventure.json': { foe: { tiers: 'testset.json#nope' } } }), /names nothing/)
})

const V = 'data/gamesets/testset/versions'

test('the newest version is the one that runs, by number, leaving out a retired edition', () => {
  const { root } = fakeRepo({
    [`${V}/0.9.0.json`]: { version: '0.9.0' }, [`${V}/0.10.2.json`]: { version: '0.10.2' }, [`${V}/0.10.10.json`]: { version: '0.10.10' },
    [`${V}/0.11.0.json`]: { version: '0.11.0', retired: true },
  })
  assert.equal(latestVersion(root, 'testset').version, '0.10.10')
  assert.equal(latestVersion(fakeRepo({}).root, 'testset'), null)
})

test('shipped.json and fights.json are built from the newest version, never from a settings file (VTTER-285)', () => {
  const { root } = fakeRepo({
    [`${V}/0.1.0.json`]: {
      gameSet: 'testset', version: '0.1.0', notes: [{ about: ['section.map'], text: 'First.' }], tables: { crew: {} },
      map: { label: 'Published' }, sheet: { fields: [] }, combat: { sides: ['a'] },
    },
    'data/gamesets/testset/map.json': { id: 'testset', label: 'Edited' },
    'data/gamesets/other/glossary.json': { terms: [] },
    'data/adventures/cave.json': { id: 'cave', scenes: [{ text: 'a secret door' }] },
  })
  assert.deepEqual(build(root).gameSets, { other: {}, testset: { version: '0.1.0', map: { id: 'testset', label: 'Published' }, sheet: { fields: [] } } })
  assert.deepEqual(buildFights(root).gameSets, {
    testset: { combat: { sides: ['a'] }, version: { gameSet: 'testset', version: '0.1.0', notes: [{ text: 'First.' }], tables: { crew: {} } } },
  })
  assert.ok(!text(root).includes('a secret door'), 'shipped.json is in the app bundle, so no scene may be in it')
  assert.deepEqual(buildFights(fakeRepo({}).root).gameSets, {}, 'a GameSet with no version has no fights')
})

test('a settings file the newest version disagrees with is unpublished, whatever the order of its keys (VTTER-285)', () => {
  const files = { [`${V}/0.1.0.json`]: { version: '0.1.0', character: { live: { properties: [{ label: 'Armour plates', id: 'armour' }, { id: 'plain', label: 'Plain' }] } }, about: { label: 'Test' } } }
  const about = 'data/gamesets/testset/about.json'
  const of = (more) => unpublished(fakeRepo({ ...files, ...more }).root, 'testset')
  assert.deepEqual(of({ [about]: { $comment: 'x', label: 'Test' } }), [])
  assert.deepEqual(of({ [about]: { label: 'Best' } }), ['about'])
  assert.deepEqual(unpublished(fakeRepo({}).root, 'testset'), ['character'], 'a GameSet with no version yet')
  assert.deepEqual(of({}), ['about'], 'a removed file')
  assert.deepEqual(of({ [about]: { label: 'Test' }, 'data/gamesets/testset/roller.json': {} }), ['roller'], 'a new file')
})

test('shipped.json is out of date until it is written again', () => {
  const version = (label) => JSON.stringify({ version: '0.1.0', notes: [], about: { label } })
  const { root } = fakeRepo({ [`${V}/0.1.0.json`]: version('One') })
  assert.equal(upToDate(root), false, 'missing')
  writeFileSync(join(root, 'data/gamesets/shipped.json'), text(root))
  assert.equal(upToDate(root), false, 'built-ins.json is missing')
  writeFileSync(join(root, 'data/gamesets/built-ins.json'), builtInsText(root))
  assert.equal(upToDate(root), false, 'built-in-maps.json is missing')
  writeFileSync(join(root, 'data/gamesets/built-in-maps.json'), builtInMapsText(root))
  assert.equal(upToDate(root), false, 'fights.json is missing')
  writeFileSync(join(root, 'data/gamesets/fights.json'), fightsText(root))
  assert.equal(upToDate(root), true)
  writeFileSync(join(root, V, '0.1.0.json'), version('Two'))
  assert.equal(upToDate(root), false, 'the newest version changed')
})

test('built-ins.json gathers every adventure in file order without its note, and refuses a clashing id (VTTER-252)', () => {
  const files = {
    'data/adventures/b.json': { $comment: 'note', id: 'b', formerIds: ['old-b'] },
    'data/adventures/a.json': { id: 'a' },
  }
  assert.deepEqual(buildBuiltIns(fakeRepo(files).root).adventures, [{ id: 'a' }, { id: 'b', formerIds: ['old-b'] }])
  assert.throws(() => buildBuiltIns(fakeRepo({ 'data/adventures/a.json': { id: 'z' } }).root), /not its file's name/)
  assert.throws(() => buildBuiltIns(fakeRepo({ ...files, 'data/adventures/a.json': { id: 'a', formerIds: ['b'] } }).root), /another built-in/)
})

test('built-in-maps.json gathers every map the same way, apart from the adventures (VTTER-225)', () => {
  const files = {
    'data/maps/forge.json': { $comment: 'note', id: 'forge', formerIds: ['old-forge'], objects: [] },
    'data/maps/cave.json': { id: 'cave', objects: [] },
    // An adventure may share a map's id: they are never looked up together.
    'data/adventures/cave.json': { id: 'cave' },
  }
  assert.deepEqual(buildBuiltInMaps(fakeRepo(files).root).maps, [{ id: 'cave', objects: [] }, { id: 'forge', formerIds: ['old-forge'], objects: [] }])
  assert.deepEqual(buildBuiltInMaps(fakeRepo({}).root).maps, [])
  assert.throws(() => buildBuiltInMaps(fakeRepo({ ...files, 'data/maps/old-forge.json': { id: 'old-forge' } }).root), /another built-in map/)
})

test("this repo's shipped.json is up to date", () => {
  assert.equal(upToDate(), true, 'run node tools/gameset-guard/shipped.mjs')
})
