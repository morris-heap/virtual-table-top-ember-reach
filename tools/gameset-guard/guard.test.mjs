// The GameSet guard's own tests (VTTER-249). Run with `npm test` in tools/gameset-guard/.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { check, commonIn, dataIn, gameIds, gameSets, gameWords, idsIn, inScope, offences, wordsIn } from './guard.mjs'
import { build, buildBuiltIns, buildFights, builtInsText, fightsText, text, upToDate } from './shipped.mjs'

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

test('shipped.json gathers every GameSet folder by id, reading map.json pointers from /data', () => {
  const { root } = fakeRepo({
    'data/gamesets/testset/map.json': { id: 'testset', label: 'Test', movement: 'testset.json#roles', properties: [] },
    'data/gamesets/other/glossary.json': { terms: [] },
  })
  const { gameSets: sets } = build(root)
  assert.deepEqual(Object.keys(sets), ['other', 'testset'])
  assert.deepEqual(sets.other, {}, 'a GameSet with no map or character rules is listed empty')
  assert.deepEqual(sets.testset.map.movement, [{ name: 'Sapper' }, { name: 'Plain' }])
  assert.equal(sets.testset.character.live.properties[0].id, 'armour')
})

test('shipped.json reads adventure.json pointers at any depth, in lists too, and leaves notes as written (VTTER-248)', () => {
  const { root } = fakeRepo({
    'data/gamesets/testset/adventure.json': {
      $comment: 'see testset.json#roles',
      attributes: 'testset.json#roles',
      checks: { skillLists: ['testset.json#roles', 'testset.json#roles'], default: { skill: 'Sapper' } },
      foe: { fields: [{ id: 'hull', label: 'Hull', type: 'number' }] },
    },
  })
  const { adventure } = build(root).gameSets.testset
  const roles = [{ name: 'Sapper' }, { name: 'Plain' }]
  assert.deepEqual(adventure.attributes, roles)
  assert.deepEqual(adventure.checks.skillLists, [roles, roles])
  assert.deepEqual(adventure.checks.default, { skill: 'Sapper' })
  assert.deepEqual(adventure.foe.fields, [{ id: 'hull', label: 'Hull', type: 'number' }])
  assert.equal(adventure.$comment, 'see testset.json#roles')
  assert.throws(() => build(fakeRepo({ 'data/gamesets/testset/adventure.json': { foe: { tiers: 'testset.json#nope' } } }).root), /names nothing/)
})

test('shipped.json reads character.json, sheet.json and screen.json pointers too (VTTER-250, VTTER-255)', () => {
  const { root } = fakeRepo({
    'data/gamesets/testset/character.json': { live: { properties: [{ id: 'armour', options: 'testset.json#roles' }] } },
    'data/gamesets/testset/screen.json': { help: { crew: 'testset.json#roles' }, title: 'See rules.json#1 for more' },
    'data/gamesets/testset/sheet.json': { picks: [{ field: 'role', rows: 'testset.json#roles' }], maxima: { hull: 'role.hull + 1' } },
  })
  const { character, sheet, screen } = build(root).gameSets.testset
  const roles = [{ name: 'Sapper' }, { name: 'Plain' }]
  assert.deepEqual(character.live.properties[0].options, roles)
  assert.deepEqual(sheet.picks[0].rows, roles)
  assert.deepEqual(screen.help.crew, roles)
  assert.equal(screen.title, 'See rules.json#1 for more', 'a text is not a pointer')
  assert.equal(sheet.maxima.hull, 'role.hull + 1', 'a formula is not a pointer')
})

test('shipped.json gathers roller.json and about.json, reading their pointers (VTTER-251)', () => {
  const { root } = fakeRepo({
    'data/gamesets/testset/roller.json': { check: { die: 12, targets: 'testset.json#roles' } },
    'data/gamesets/testset/about.json': { label: 'Test', landing: { lead: 'See testset.json for more' } },
  })
  const { roller, about } = build(root).gameSets.testset
  assert.deepEqual(roller.check.targets, [{ name: 'Sapper' }, { name: 'Plain' }])
  assert.equal(about.landing.lead, 'See testset.json for more', 'a text is not a pointer')
})

test('shipped.json refuses a map whose id is not its folder, or a pointer that names nothing', () => {
  assert.throws(() => build(fakeRepo({ 'data/gamesets/testset/map.json': { id: 'wrong' } }).root), /has id "wrong"/)
  assert.throws(() => build(fakeRepo({ 'data/gamesets/testset/map.json': { id: 'testset', m: 'testset.json#nope' } }).root), /names nothing/)
})

test('shipped.json is out of date until it is written again', () => {
  const { root } = fakeRepo({})
  assert.equal(upToDate(root), false, 'missing')
  writeFileSync(join(root, 'data/gamesets/shipped.json'), text(root))
  assert.equal(upToDate(root), false, 'built-ins.json is missing')
  writeFileSync(join(root, 'data/gamesets/built-ins.json'), builtInsText(root))
  assert.equal(upToDate(root), false, 'fights.json is missing')
  writeFileSync(join(root, 'data/gamesets/fights.json'), fightsText(root))
  assert.equal(upToDate(root), true)
  writeFileSync(join(root, 'data/gamesets/testset/character.json'), JSON.stringify({ live: { properties: [] } }))
  assert.equal(upToDate(root), false, 'a character.json changed')
})

test('fights.json gathers each combat.json, its pointers read, with the version it names whole (VTTER-36)', () => {
  const { root } = fakeRepo({
    'data/gamesets/testset/combat.json': { version: './versions/1.0.json', setup: [{ options: 'testset.json#roles' }] },
    'data/gamesets/testset/versions/1.0.json': { gameSet: 'testset', version: '1.0', note: 'see testset.json#roles' },
  })
  const { combat, version } = buildFights(root).gameSets.testset
  assert.deepEqual(combat.setup[0].options, [{ name: 'Sapper' }, { name: 'Plain' }])
  assert.equal(combat.version, undefined, 'the version is gathered whole, not named')
  assert.deepEqual(version, { gameSet: 'testset', version: '1.0', note: 'see testset.json#roles' })
  assert.deepEqual(buildFights(fakeRepo({}).root).gameSets, {}, 'a GameSet without combat.json has no fights')
  assert.throws(() => buildFights(fakeRepo({ 'data/gamesets/testset/combat.json': { version: '../other.json' } }).root), /version must name a file/)
})

test('shipped.json gathers library.json and migrations.json, and never an adventure (VTTER-252)', () => {
  const { root } = fakeRepo({
    'data/gamesets/testset/library.json': { enemies: { hint: 'x', entries: 'testset.json#roles' } },
    'data/gamesets/testset/migrations.json': { sheet: [{ field: 'role', values: { Digger: 'Sapper' } }], foes: 'testset.json#roles' },
    'data/adventures/cave.json': { id: 'cave', scenes: [{ text: 'a secret door' }] },
  })
  const { library, migrations } = build(root).gameSets.testset
  const roles = [{ name: 'Sapper' }, { name: 'Plain' }]
  assert.deepEqual(library.enemies, { hint: 'x', entries: roles })
  assert.deepEqual(migrations.foes, roles)
  assert.deepEqual(migrations.sheet[0].values, { Digger: 'Sapper' })
  assert.ok(!text(root).includes('a secret door'), 'shipped.json is in the app bundle, so no scene may be in it')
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

test("this repo's shipped.json is up to date", () => {
  assert.equal(upToDate(), true, 'run node tools/gameset-guard/shipped.mjs')
})
