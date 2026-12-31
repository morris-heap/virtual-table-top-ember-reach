/**
 * The GameSet schema and published versions (VTTER-132): docs/object-model/schema.md and
 * docs/decisions/2026-12-03-gameset-versions.md. One test for each refusal.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkDefinition, checkMap, type GameSetDefinition, type TableDef } from '../src/gameset/schema.ts'
import { checkStore, comparePatches, hashText, lockStore, type Store, type VersionFile } from '../src/gameset/versions.ts'
import { checkRule, TURN_ORDERS } from '../src/rules/check.ts'
import { publishVersion } from '../src/gameset/publish.ts'
import { OWN_WORK, unresolvedByGame, type RuleRecord, type SharedFile } from '../src/rules/records.ts'
import { MATERIALS, nextPatch, pebblefall } from './fixtures/pebblefall.ts'

const problems = (def: unknown) => checkDefinition(def, { materials: MATERIALS }).problems.join('\n')
const edit = (change: (def: GameSetDefinition) => void) => {
  const def = pebblefall()
  change(def)
  return def
}
const sling = (def: GameSetDefinition) => def.tables!.sling!
const walker = (def: GameSetDefinition) => def.tables!.walker! as Required<TableDef>

describe('the schema', () => {
  it('passes a whole, well-formed GameSet', () => {
    expect(problems(pebblefall())).toBe('')
  })

  it('refuses a missing row', () => {
    expect(problems(edit((d) => { walker(d).properties.sling!.default = 'boulder' }))).toMatch(/sling: default names no row of sling/)
  })

  it('refuses a missing table', () => {
    expect(problems(edit((d) => { walker(d).properties.sling!.table = 'catapult' }))).toMatch(/no table "catapult"/)
    expect(problems(edit((d) => { d.formulas = { reach: 'lookup(catapult, 1)' } }))).toMatch(/no table "catapult"/)
  })

  it('refuses a missing effect', () => {
    expect(problems(edit((d) => { (d.actions as any).throw.steps[1].effect = 'miss' }))).toMatch(/no effect "miss"/)
  })

  it('refuses a missing event', () => {
    expect(problems(edit((d) => { d.handlers = [{ on: 'dusk', apply: 'hit' }] }))).toMatch(/no event "dusk"/)
  })

  it('refuses a value of the wrong type, out of range, or a wrong default', () => {
    expect(problems(edit((d) => { (sling(d).rows!.pebble as any).reach = 'far' }))).toMatch(/rows\.pebble\.reach: must be a whole number/)
    expect(problems(edit((d) => { (sling(d).rows!.pebble as any).harm = -1 }))).toMatch(/harm: is below the minimum, 0/)
    expect(problems(edit((d) => { (sling(d).rows!.pebble as any).kind = 'huge' }))).toMatch(/kind: is one of light, heavy/)
    expect(problems(edit((d) => { d.properties!.round!.default = 'one' }))).toMatch(/properties\.round: default must be a whole number/)
    expect(problems(edit((d) => { walker(d).properties.guard = { type: 'int', min: 1, options: ['a'] } as any })))
      .toMatch(/"options" doesn't go on a int Property/)
    expect(problems(edit((d) => { walker(d).properties.guard = { type: 'colour' } as any }))).toMatch(/unknown type "colour"/)
  })

  it('refuses a row that leaves out a column with no default', () => {
    expect(problems(edit((d) => { delete (sling(d).rows!.pebble as any).aim }))).toMatch(/rows\.pebble: needs "aim", which has no default/)
  })

  it('refuses a stored value for a formula Property', () => {
    expect(problems(edit((d) => { sling(d).properties!.total = { type: 'formula', value: 'aim + harm' }; (sling(d).rows!.pebble as any).total = 3 })))
      .toMatch(/is a formula, which is worked out and never stored/)
  })

  it('refuses an unreadable formula', () => {
    expect(problems(edit((d) => { walker(d).properties.strain!.value = 'max(0, wear -' }))).toMatch(/properties\.strain: Unexpected end/)
    expect(problems(edit((d) => { (d.diceChecks as any).shot.add = 'sling.aim +' }))).toMatch(/diceChecks\.shot: Unexpected end/)
  })

  it('refuses an effect that applies itself', () => {
    expect(problems(edit((d) => { (d.effects as any).hit.push({ do: 'apply', effect: 'hit' }) }))).toMatch(/effects\.hit: applies itself/)
  })

  it('refuses a name that nothing defines', () => {
    expect(problems(edit((d) => { (d.diceChecks as any).shot.add = 'sling.speed' }))).toMatch(/names: "sling\.speed" is read/)
    expect(problems(edit((d) => { (d.effects as any).hit[0].value = 'heft' }))).toMatch(/names: "heft" is read/)
    expect(problems(edit((d) => { walker(d).properties.strain!.value = 'wear - stamina' }))).toMatch(/names: "stamina" is read/)
    expect(problems(edit((d) => { d.conditions = { shut: { bars: [{ property: 'wera', against: 'more' }] } } }))).toMatch(/names: "wera" is read/)
  })

  it('resolves locals, carried values, game Properties and one step through a reference', () => {
    const def = edit((d) => {
      d.conditions = { dazed: { handlers: [{ on: 'start-of-turn', apply: [{ do: 'add', property: 'wear', value: 'condition.sting' }] }] } }
      ;(d.effects as any).daze = [{ do: 'apply', condition: 'dazed', with: { sting: 1 } }]
      ;(d.actions as any).throw.steps.push({ do: 'apply', effect: 'daze', target: 'target', when: 'shotRoll.natural == 10 and game.round > 0' })
      ;(d.diceChecks as any).shot.add = 'self.sling.aim + strain'
    })
    expect(problems(def)).toBe('')
  })

  it('joins a group only through a reference named after its type', () => {
    const band = { properties: { coin: { type: 'int' as const, min: 0, default: 0, live: true } } }
    const joined = edit((d) => {
      d.groups = { band }
      walker(d).properties.band = { type: 'reference', group: 'band', live: true }
      ;(d.effects as any).hit.push({ do: 'add', target: 'group:band', property: 'coin', value: 'band.coin + 1' })
    })
    expect(problems(joined)).toBe('')
    expect(problems(edit((d) => { d.groups = { band }; walker(d).properties.band = { type: 'int' } })))
      .toMatch(/properties\.band: is named after the group type "band"/)
    expect(problems(edit((d) => { (d.effects as any).hit[0].target = 'group:band' }))).toMatch(/no group type "band"/)
  })

  it('allows alternate-entities in a GameSet only, not in the rule format\'s shared turn orders', () => {
    expect(TURN_ORDERS).not.toContain('alternate-entities')
    const economy = { slots: { die: { count: 1, refresh: 'start-of-turn' } }, turnOrder: 'alternate-entities' }
    expect(checkRule({ actionEconomy: economy }).problems.join('\n')).toMatch(/turnOrder is one of side-phases, initiative, free$/m)
    expect(problems(pebblefall())).toBe('')
  })

  it('refuses an unknown setting or key, and uses', () => {
    expect(problems(edit((d) => { d.gm = 'sometimes' }))).toMatch(/gm: is one of/)
    expect(problems(edit((d) => { d.dice = 'cards' }))).toMatch(/dice: is one of server, device/)
    expect(problems(edit((d) => { d.turnOrder = 'whenever' }))).toMatch(/turnOrder: is one of/)
    expect(problems(edit((d) => { d.sides = { fixed: ['red'] } }))).toMatch(/sides\.fixed: lists two or more/)
    expect(problems(edit((d) => { d.lighting = 'dynamic' }))).toMatch(/unknown key "lighting"/)
    expect(problems(edit((d) => { d.uses = ['hit'] }))).toMatch(/uses: a published version is whole/)
    expect(problems(edit((d) => { d.version = '0.1' }))).toMatch(/version: must be edition\.patch/)
  })

  it('refuses a material that does not exist, or that gives a non-material property', () => {
    expect(problems(edit((d) => { d.map!.materials!.lava = { ground: { difficult: true } } }))).toMatch(/map\.materials\.lava: no such material/)
    expect(problems(edit((d) => { d.map!.materials!.mud = { ground: { patrol: 'loop' } } }))).toMatch(/"patrol" isn't marked material/)
    expect(problems(edit((d) => { d.map!.materials!.mud = { ground: { burning: true } } }))).toMatch(/no map property "burning"/)
  })

  describe('map types, generators and modifiers (VTTER-141)', () => {
    const shed = { id: 'shed', label: 'Shed', kind: 'enclosure', material: 'stone' }
    const typed = (change: (map: Record<string, any>) => void) => problems(edit((d) => {
      d.map = { properties: [...d.map!.properties, { name: 'soggy', effect: 'modifier', modifiers: [{ on: 'sling', op: 'add', value: 1 }] }] as never, types: [shed] }
      change(d.map as Record<string, any>)
    }))

    it('refuses a type twice, of no kind, or with a material or Property this GameSet lacks', () => {
      expect(typed((m) => { m.types.push(shed) })).toMatch(/"shed" is listed twice/)
      expect(typed((m) => { m.types = [{ ...shed, kind: 'cloud' }] })).toMatch(/type\.shed: kind is one of space/)
      expect(typed((m) => { m.types = [{ ...shed, material: 'lava' }] })).toMatch(/type\.shed: no material "lava"/)
      expect(typed((m) => { m.types = [{ ...shed, props: { haunted: true } }] })).toMatch(/type\.shed: no map property "haunted"/)
      expect(typed((m) => { m.types = [{ ...shed, ref: { field: 'x', label: 'X' } }] })).toMatch(/ref is \{ field, label \}, on an Entity/)
    })

    it('lets a GameSet add its own material, with a label and a look', () => {
      const lava = { label: 'Lava', look: { color: '#ff0000', texture: 'fire' } }
      expect(typed((m) => { m.materials = { lava }; m.types = [{ ...shed, material: 'lava' }] })).not.toMatch(/lava/)
    })

    it('refuses an effect the app lacks, and a modifier of nothing it declares', () => {
      const effect = (p: object) => typed((m) => { m.properties.push({ name: 'odd', ...p }) })
      expect(effect({ effect: 'teleports' })).toMatch(/map\.odd: effect is one of/)
      expect(effect({ effect: 'modifier' })).toMatch(/lists what it changes/)
      expect(effect({ effect: 'modifier', modifiers: [{ on: 'charm', op: 'add', value: 1 }] })).toMatch(/changes "charm", which is no Property/)
      expect(effect({ effect: 'modifier', modifiers: [{ on: 'sling', op: 'doubles', value: 1 }] })).toMatch(/op is one of set, add/)
    })

    it('refuses a generator built from types it lacks, or of the wrong kind', () => {
      const gen = { id: 'maze', label: 'Maze', layout: 'maze', types: { floor: 'shed', barrier: 'hedge', start: 'shed', exit: 'shed' } }
      const found = typed((m) => { m.generators = [gen] })
      expect(found).toMatch(/generator\.maze: barrier: no map type "hedge"/)
      expect(found).toMatch(/floor: "shed" is not of kind route/)
    })

    it('refuses a patch that removes a type: retire it instead', () => {
      const before = edit((d) => { d.map!.types = [shed] })
      const after = edit((d) => { d.map!.types = [] })
      expect(comparePatches(before, after).join()).toMatch(/removes "type\.shed"/)
    })

    describe('units and measured values (VTTER-273)', () => {
      const pace = { id: 'pace', one: 'pace', label: 'paces', size: 1, start: 2, max: 9 }
      const deep = { name: 'deep', value: { type: 'number', measured: true } }
      const measured = (change: (m: any) => void) => typed((m) => { m.units = [pace]; m.properties = [...(m.properties ?? []), deep]; change(m) })

      it('passes sound ones, and refuses units that cannot be used', () => {
        expect(measured(() => {})).not.toMatch(/units|deep/)
        expect(measured((m) => { m.units = [{ ...pace, size: 3 }] })).toMatch(/map\.units: pace: the first unit has the size 1/)
      })

      it('refuses a measured value with no units, on something that is no number, or given by a type or a material', () => {
        expect(measured((m) => { delete m.units })).toMatch(/map\.deep: has a measured value, so the map needs units/)
        expect(measured((m) => { m.properties = [{ name: 'deep', value: { type: 'text', measured: true } }] })).toMatch(/map\.deep: measured is true, on a number/)
        expect(measured((m) => { m.properties = [{ ...deep, material: true }] })).toMatch(/material can't give it/)
        expect(measured((m) => { m.types = [{ ...shed, props: { deep: 4 } }] })).toMatch(/type\.shed: "deep" is measured, so a type can't give it/)
      })

      it('refuses a patch that takes a unit away, changes its size or lowers its max', () => {
        const patched = (units: object[]) => comparePatches(edit((d) => { d.map!.units = [pace] }), edit((d) => { d.map!.units = units as never })).join()
        expect(patched([{ ...pace, id: 'step' }])).toMatch(/removes "unit\.pace"/)
        expect(patched([{ ...pace, size: 2 }])).toMatch(/changes the size of "unit\.pace"/)
        expect(patched([{ ...pace, max: 5 }])).toMatch(/lowers the max of "unit\.pace"/)
      })
    })

    it('passes every shipped map.json', () => {
      const shipped = JSON.parse(readFileSync(new URL('../../../data/gamesets/shipped.json', import.meta.url), 'utf8')) as { gameSets: Record<string, { map?: any }> }
      const materials = (JSON.parse(readFileSync(new URL('../../../data/materials.json', import.meta.url), 'utf8')) as { materials: { id: string }[] }).materials.map((m) => m.id)
      const found: string[] = []
      for (const { map } of Object.values(shipped.gameSets)) {
        if (map) checkMap({ units: map.units, pieces: map.pieces, properties: map.properties, materials: map.materials, types: map.types, generators: map.generators }, { materials }, (at, m) => found.push(`${map.id} ${at}: ${m}`))
      }
      expect(found).toEqual([])
    })
  })

  it('needs notes, each about something the version has', () => {
    expect(problems(edit((d) => { d.notes = [] }))).toMatch(/notes: lists at least one patch note/)
    expect(problems(edit((d) => { d.notes = [{ about: ['effect.miss'], text: 'Misses hurt now.' }] }))).toMatch(/about "effect\.miss", which this version doesn't have/)
    expect(problems(edit((d) => { d.notes = [{ about: ['effect.hit', 'sling.pebble'], text: 'Pebbles hit harder.' }] }))).toBe('')
  })

  it('lists an event loop that stops itself, and refuses one that cannot stop', () => {
    const loop = { on: 'changed:wear', when: 'wear < 10', apply: [{ do: 'add', property: 'wear', value: 1 }] }
    const checked = checkDefinition(edit((d) => { d.handlers = [loop] }), { materials: MATERIALS })
    expect(checked.problems).toEqual([])
    expect(checked.loops).toEqual(['handlers[0]: changed:wear can change wear again'])
    const { when: _, ...endless } = loop
    expect(problems(edit((d) => { d.handlers = [endless] }))).toMatch(/can set itself off again/)
  })
})

const fileOf = (def: GameSetDefinition): VersionFile =>
  ({ gameSet: def.gameSet, file: `${def.version}.json`, text: `${JSON.stringify(def, null, 2)}\n` })
const storeOf = (defs: GameSetDefinition[], extra: Partial<Store> = {}): Store => {
  const files = defs.map(fileOf)
  return { files, lock: lockStore(files, {}).lock, materials: MATERIALS, loops: {}, ...extra }
}
const storeProblems = (store: Store) => checkStore(store).problems.join('\n')

describe('the lock', () => {
  it('passes locked versions', () => {
    expect(storeProblems(storeOf([pebblefall(), nextPatch(pebblefall())]))).toBe('')
  })

  it('refuses a locked file that changed', () => {
    const store = storeOf([pebblefall()])
    store.files[0]!.text = store.files[0]!.text.replace('Pebble sling', 'Pebble slinger')
    expect(storeProblems(store)).toMatch(/0\.1\.0\.json: changed after it was published/)
  })

  it('refuses a lock entry whose file is gone', () => {
    const store = storeOf([pebblefall(), nextPatch(pebblefall())])
    store.files.pop()
    expect(storeProblems(store)).toMatch(/pebblefall@0\.1\.1 has no file: a published version is never removed/)
  })

  it('refuses a version file with no lock entry', () => {
    const store = storeOf([pebblefall()])
    store.files.push(fileOf(nextPatch(pebblefall())))
    expect(storeProblems(store)).toMatch(/0\.1\.1\.json: has no lock entry/)
  })

  it('refuses a file whose name and contents disagree', () => {
    const file = { ...fileOf(pebblefall()), file: '0.2.0.json' }
    expect(storeProblems({ files: [file], lock: lockStore([file], {}).lock, materials: MATERIALS, loops: {} }))
      .toMatch(/says it is pebblefall@0\.1\.0, not pebblefall@0\.2\.0/)
    const named = { ...fileOf(pebblefall()), file: 'latest.json' }
    expect(storeProblems({ files: [named], lock: {}, materials: MATERIALS, loops: {} })).toMatch(/is named <edition>\.<patch>\.json/)
  })

  it('adds entries and never rewrites one', () => {
    const [first, second] = [fileOf(pebblefall()), fileOf(nextPatch(pebblefall()))]
    const { lock, added } = lockStore([first!, second!], { 'pebblefall@0.1.0': 'kept' })
    expect(added).toEqual(['pebblefall@0.1.1'])
    expect(lock['pebblefall@0.1.0']).toBe('kept')
  })

  it('hashes a Windows and a Linux checkout alike', () => {
    expect(hashText('{\r\n  "a": 1\r\n}\r\n')).toBe(hashText('{\n  "a": 1\n}\n'))
    expect(hashText('﻿{}\n')).toBe(hashText('{}\n'))
  })

  it('refuses removing a material id that a locked version uses', () => {
    expect(storeProblems(storeOf([pebblefall()], { materials: ['none', 'stone'] })))
      .toMatch(/uses material "mud", which is gone from data\/materials\.json/)
  })
})

describe('patches', () => {
  const compare = (change: (def: GameSetDefinition) => void, note = true) => {
    const after = nextPatch(pebblefall())
    change(after)
    // Cover every change with a note, unless the test is about notes, so each test sees only its own refusal.
    if (note) after.notes = [{ about: ['game', 'sling', 'walker', 'stone'], text: 'Changes.' }]
    return comparePatches(pebblefall(), after).join('\n')
  }

  it('passes a patch that only adds, with a note about it', () => {
    expect(comparePatches(pebblefall(), edit((d) => {
      d.version = '0.1.1'
      sling(d).rows!.flint = { name: 'Flint sling', reach: 4, aim: 2, harm: 3 }
      walker(d).properties.heft = { type: 'int', min: 0, default: 1 }
      d.notes = [{ about: ['sling.flint', 'walker.heft'], text: 'Flint slings reach farther. Walkers now carry heft.' }]
    }))).toEqual([])
  })

  it('refuses removing a row, a Property or a table', () => {
    expect(compare((d) => { delete sling(d).rows!.pebble })).toMatch(/removes "sling\.pebble"/)
    expect(compare((d) => { delete walker(d).properties.limit })).toMatch(/removes "walker\.limit"/)
    expect(compare((d) => { delete d.tables!.sling; delete walker(d).properties.sling })).toMatch(/removes "sling"/)
  })

  it('refuses a rename, which is a removal', () => {
    expect(compare((d) => {
      walker(d).properties.toughness = walker(d).properties.guard!
      delete walker(d).properties.guard
    })).toMatch(/removes "walker\.guard"/)
  })

  it('refuses retyping a Property', () => {
    expect(compare((d) => { walker(d).properties.guard = { type: 'string' } })).toMatch(/changes the type of "walker\.guard" from int to string/)
  })

  it('refuses pointing a reference or table Property at another table or group', () => {
    expect(compare((d) => {
      d.tables!.stone = { properties: { weight: { type: 'int', default: 1 } }, rows: { grit: {} } }
      walker(d).properties.sling = { type: 'reference', table: 'stone', default: 'grit' }
    })).toMatch(/points "walker\.sling" at stone instead of sling, which is a change of type/)
  })

  it('refuses adding a Property with no default to something that existed', () => {
    expect(compare((d) => { walker(d).properties.heft = { type: 'int', min: 0 } })).toMatch(/adds the Property "walker\.heft" with no default/)
    expect(compare((d) => { d.properties!.weather = { type: 'string' } })).toMatch(/adds the Property "game\.weather" with no default/)
  })

  it('refuses narrowing a Property', () => {
    expect(compare((d) => { walker(d).properties.name!.max = 20 })).toMatch(/lowers the max of "walker\.name"/)
    expect(compare((d) => { sling(d).properties!.reach!.min = 2 })).toMatch(/raises the min of "sling\.reach"/)
    expect(compare((d) => { sling(d).properties!.kind!.options = ['light'] })).toMatch(/takes options from "sling\.kind" \(heavy\)/)
    expect(compare((d) => { walker(d).properties.name!.options = ['Ada'] })).toMatch(/takes options from "walker\.name"/)
  })

  it('refuses a change that no note is about, from .1 on', () => {
    expect(compare((d) => { (sling(d).rows!.pebble as any).harm = 3 }, false)).toMatch(/changes "sling\.pebble", but no note is about it/)
    expect(compare((d) => {
      (sling(d).rows!.pebble as any).harm = 3
      d.notes = [{ about: ['sling'], text: 'Pebble slings hit harder: 3 harm.' }]
    }, false)).toBe('')
  })

  it("treats a table's instance Properties as saved data, since live instances hold them", () => {
    const before = edit((d) => { sling(d).instance = { stones: { type: 'int', min: 0, max: 'harm' as never, default: 'harm' } } })
    const compareInstance = (change: (def: GameSetDefinition) => void) => {
      const after = nextPatch(before)
      change(after)
      after.notes = [{ about: ['sling'], text: 'Changes.' }]
      return comparePatches(before, after).join('\n')
    }
    expect(compareInstance((d) => { delete sling(d).instance!.stones })).toMatch(/removes "sling\.instance\.stones"/)
    expect(compareInstance((d) => { sling(d).instance!.stones!.max = 'aim' as never })).toMatch(/changes the max of "sling\.instance\.stones" to a different formula/)
    expect(compareInstance((d) => { sling(d).instance!.owner = { type: 'string' } }))
      .toMatch(/adds the instance Property "sling\.instance\.owner" with no default: live instances don't have it/)
    expect(compareInstance((d) => { sling(d).instance!.owner = { type: 'string', default: '' } })).toBe('')
  })

  it('checks every patch against the one before', () => {
    const third = edit((d) => { d.version = '0.1.2'; delete sling(d).rows!.pebble; d.notes = [{ about: ['sling'], text: 'x' }] })
    expect(storeProblems(storeOf([pebblefall(), nextPatch(pebblefall()), third]))).toMatch(/0\.1\.2\.json: removes "sling\.pebble"/)
  })
})

describe('old versions', () => {
  // Patch 0 reads a name the current schema can't resolve, and patch 1 fixes it.
  const broken = () => edit((d) => { (d.diceChecks as any).shot.add = 'sling.speed' })
  const fixed = () => edit((d) => { d.version = '0.1.1'; d.notes = [{ about: ['check.shot'], text: 'Shots add the sling\'s aim.' }] })

  it('checks the latest patch of each edition against the current schema', () => {
    expect(storeProblems(storeOf([pebblefall(), { ...broken(), version: '0.1.1', notes: [{ about: ['check.shot'], text: 'x' }] }])))
      .toMatch(/0\.1\.1\.json: names: "sling\.speed" is read/)
  })

  it('holds an older patch only to its hash', () => {
    expect(storeProblems(storeOf([broken(), fixed()]))).toBe('')
  })

  it('exempts a retired edition from the latest-patch check', () => {
    const retired = { ...broken(), version: '0.1.1', retired: true as const, notes: [{ about: ['check.shot'], text: 'This edition is retired.' }] }
    expect(storeProblems(storeOf([pebblefall(), retired]))).toBe('')
    expect(problems({ ...retired, retired: 'yes' })).toMatch(/retired: is true, or left out/)
  })

  it('checks each edition on its own', () => {
    // A new edition may remove what a patch may not.
    const next = edit((d) => { d.version = '0.2.0'; delete sling(d).rows!.pebble; delete walker(d).properties.sling!.default })
    expect(storeProblems(storeOf([pebblefall(), next]))).toBe('')
  })
})

describe('publishing', () => {
  /** Pebblefall's sling table, as a shared definition of our own (made up for the test). */
  const shared = (over: Partial<SharedFile> = {}): SharedFile => ({
    sourceId: 'pebblefall', license: OWN_WORK, attribution: 'Not required',
    tables: { sling: { ...pebblefall().tables!.sling!, locator: 'rules#slings', coverage: 'full', gaps: [] } },
    ...over,
  })
  const draft = () => edit((d) => { delete d.tables!.sling })
  const publish = (from: SharedFile, exists = false, into: unknown = draft()) =>
    publishVersion(into, from, { materials: MATERIALS, exists })

  it('copies the shared definitions into the draft, without their labels', () => {
    const { definition, problems: found } = publish(shared())
    expect(found).toEqual([])
    expect(definition).toEqual(pebblefall())
  })

  it('refuses a name in both the draft and the shared definitions', () => {
    expect(publish(shared(), false, pebblefall()).problems.join('\n')).toMatch(/tables\.sling is in the draft and in the shared definitions/)
  })

  it('refuses a third-party game, which is never published', () => {
    expect(publish(shared({ license: 'CC-BY-4.0' })).problems.join('\n')).toMatch(/not our own work/)
  })

  it('refuses a version that is already published', () => {
    expect(publish(shared(), true).problems.join('\n')).toMatch(/already published, and a version never changes/)
  })

  it('refuses a result that fails the check', () => {
    const bad = shared()
    ;(bad.tables!.sling!.rows as Record<string, object>).pebble = { name: 'Pebble sling', reach: 'far', aim: 1, harm: 2 }
    expect(publish(bad).problems.join('\n')).toMatch(/rows\.pebble\.reach: must be a whole number/)
  })
})

describe('labeled records', () => {
  it('lists per game the names nothing defines yet', () => {
    const rule = {
      tables: { sling: { rows: { pebble: { aim: 1 } } } },
      effects: { hit: [{ do: 'roll', dice: '1d6', as: 'harm' }, { do: 'add', target: 'target', property: 'wear', value: 'harm.total + sling.aim + heft' }] },
    }
    const files = [{ records: [{ sourceId: 'made-up', rule } as unknown as RuleRecord] }]
    expect(unresolvedByGame(files, [])).toEqual(new Map([['made-up', ['heft']]]))
  })
})

describe('approved loops', () => {
  const looping = () => edit((d) => {
    d.handlers = [{ on: 'changed:wear', when: 'wear < 10', apply: [{ do: 'add', property: 'wear', value: 1 }] }]
  })
  const loop = 'handlers[0]: changed:wear can change wear again'

  it('refuses a loop nobody approved', () => {
    expect(storeProblems(storeOf([looping()]))).toMatch(/event loop needs review: handlers\[0\]/)
  })

  it('passes an approved loop and lists it', () => {
    const checked = checkStore(storeOf([looping()], { loops: { pebblefall: [{ loop, why: 'Stops at 10 wear.' }] } }))
    expect(checked.problems).toEqual([])
    expect(checked.approved).toEqual([`pebblefall: ${loop} (Stops at 10 wear.)`])
  })

  it('refuses an approval for a loop that is gone, or with no reason', () => {
    expect(storeProblems(storeOf([pebblefall()], { loops: { pebblefall: [{ loop, why: 'Stops at 10 wear.' }] } })))
      .toMatch(/is no longer a loop: remove it/)
    expect(storeProblems(storeOf([looping()], { loops: { pebblefall: [{ loop, why: '' }] } }))).toMatch(/"why": why it always ends/)
  })
})

describe('points and budgets', () => {
  const worth = (points: unknown, budgets: Record<string, number> | null = { small: 2 }) => edit((d) => {
    if (budgets) d.budgets = budgets
    ;(d.actions as any).throw.points = points
  })
  const check = (def: GameSetDefinition) => checkDefinition(def, { materials: MATERIALS })

  it('passes an action within its budget, its extra included', () => {
    for (const points of [{ budget: 'small', pieces: { reach: 2 } }, { budget: 'small', extra: 1, pieces: { reach: 2, daze: 1 } }]) {
      expect(check(worth(points))).toMatchObject({ problems: [], warnings: [] })
    }
  })

  it('warns, without failing, when an action is over its budget', () => {
    const checked = check(worth({ budget: 'small', extra: -1, pieces: { reach: 2 } }))
    expect(checked.problems).toEqual([])
    expect(checked.warnings).toEqual(['actions.throw: 2 points, over the 1 of "small"'])
  })

  it.each([
    ['a budget nothing names', worth({ budget: 'large', pieces: {} }), /no budget "large"/],
    ['no budgets at all', worth({ budget: 'small', pieces: {} }, null), /no budget "small"/],
    ['pieces that are not numbers', worth({ budget: 'small', pieces: { reach: 'far' } }), /pieces\.reach: must be a whole number/],
    ['an extra that is not a whole number', worth({ budget: 'small', extra: 0.5, pieces: {} }), /extra: must be a whole number/],
    ['an unknown key', worth({ budget: 'small', pieces: {}, tier: 1 }), /unknown key "tier"/],
    ['a budget that is not a number', worth(undefined, { small: -1 }), /budgets\.small/],
  ])('refuses %s', (_name, def, message) => {
    expect(check(def).problems.join('\n')).toMatch(message)
  })

  it('passes a warning through the version check, without failing it', () => {
    const def = worth({ budget: 'small', pieces: { reach: 3 } })
    const checked = checkStore(storeOf([def]))
    expect(checked.problems).toEqual([])
    expect(checked.warnings).toEqual([expect.stringMatching(/actions\.throw: 3 points, over the 2/)])
  })

  it('needs no patch note for points, which players never see', () => {
    const before = pebblefall()
    const after = nextPatch(before)
    ;(after.actions as any).throw.points = { budget: 'small', pieces: { reach: 1 } }
    after.notes = [{ text: 'Nothing changes in play.' }]
    expect(comparePatches(before, after)).toEqual([])
  })
})
