/**
 * A version's sections (VTTER-285): every part of a game beside its rules is checked, locked and held to the patch rules.
 * Each case takes the newest version of a shipped GameSet and breaks one thing.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { gameSetIds, gather, latestVersion, unpublished } from '../../gameset-guard/sections.mjs'
import { publishVersion } from '../src/gameset/publish.ts'
import { checkDefinition, SECTIONS, type GameSetDefinition } from '../src/gameset/schema.ts'
import { checkSections, unshippedImages } from '../src/gameset/sections.ts'
import { checkStore, comparePatches, hashText, type Store } from '../src/gameset/versions.ts'
import { MATERIALS, pebblefall } from './fixtures/pebblefall.ts'

type Obj = Record<string, any>
const root = fileURLToPath(new URL('../../../', import.meta.url))
const materials = (JSON.parse(readFileSync(`${root}data/materials.json`, 'utf8')) as { materials: { id: string }[] }).materials.map((m) => m.id)
const shipped = gameSetIds(root).map((id) => [id, latestVersion(root, id) as GameSetDefinition] as const)
const loops = Object.fromEntries(shipped.map(([id]) => [id, JSON.parse(readFileSync(`${root}data/gamesets/${id}/loops.json`, 'utf8'))]))

const change = (def: GameSetDefinition, edit: (def: Obj) => void) => {
  const out = structuredClone(def)
  edit(out)
  return out
}
/** What `npm run gameset -- check` says of one version, published as it is. */
const check = (def: GameSetDefinition, over: Partial<Store> = {}) => {
  const text = JSON.stringify(def)
  return checkStore({
    files: [{ gameSet: def.gameSet, file: `${def.version}.json`, text }], lock: { [`${def.gameSet}@${def.version}`]: hashText(text) },
    materials, loops: { [def.gameSet]: loops[def.gameSet] }, sections: checkSections, ...over,
  }).problems
}
/** The shipped GameSet with the most sections, which every kind of section is tried on. */
const [, full] = shipped.toSorted(([, a], [, b]) => SECTIONS.filter((s) => b[s]).length - SECTIONS.filter((s) => a[s]).length)[0]!
const section = (name: string) => full[name] as Obj

describe.each(shipped)('%s', (id, def) => {
  it('passes, and holds everything its settings files say', () => {
    expect(check(def)).toEqual([])
    expect(unpublished(root, id)).toEqual([])
  })

  it('points at nothing outside itself', () => {
    expect(JSON.stringify(def)).not.toMatch(/"[^" ]*\.json#[^" ]*"/)
  })

  it('needs the sections its kind of play needs', () => {
    for (const name of ['map', 'about', ...(def.playedFrom.includes('adventure') ? ['character', 'adventure', 'sheet', 'screen'] : [])]) {
      expect(check(change(def, (d) => { delete d[name] })).join('\n'), name).toContain(`${name}: is missing`)
    }
  })
})

describe('every section', () => {
  it('is tried here', () => {
    expect(SECTIONS.filter((name) => !full[name])).toEqual([])
  })

  describe.each(SECTIONS)('%s', (name) => {
    it('can\'t be renamed', () => {
      expect(check(change(full, (d) => { d[`${name}-x`] = d[name]; delete d[name] })).join('\n')).toContain(`unknown key "${name}-x"`)
    })

    it('can\'t be removed by a patch', () => {
      const next = change(full, (d) => { delete d[name] })
      expect(comparePatches(full, next).join('\n')).toContain(`removes "section.${name}"`)
    })

    it('can\'t have a part of it renamed', () => {
      for (const key of Object.keys(section(name))) {
        const broken = change(full, (d) => { d[name][`${key}X`] = d[name][key]; delete d[name][key] })
        expect(check(broken).filter((p) => p.includes(name)), `${name}.${key}`).not.toEqual([])
      }
    })

    it('can\'t be anything but an object', () => {
      expect(check(change(full, (d) => { d[name] = [] })).join('\n')).toContain(`${name}: must be an object`)
    })

    it('is locked once published', () => {
      const lock = { [`${full.gameSet}@${full.version}`]: hashText(JSON.stringify(full)) }
      const edited = change(full, (d) => { d[name] = { ...d[name], extra: 1 } })
      expect(check(edited, { lock }).join('\n')).toMatch(/changed after it was published/)
    })
  })
})

describe('what is in a section', () => {
  const cases: [string, (d: Obj) => void, RegExp][] = [
    ['a value left in another file', (d) => { d.about.label = 'other.json#name' }, /about\.label: points at other\.json#name/],
    ['a map with a cost that is no number', (d) => { d.map.movement.difficultCost = 'two' }, /map\.movement\.difficultCost: must be a whole number/],
    ['tokens on a map the app can\'t measure', (d) => { d.map.pieces.ranges = 'far' }, /map: pieces: ranges must be a list/],
    ['a live property of no known type', (d) => { d.character.live.properties[0].type = 'mood' }, /character: .*unknown type mood/],
    ['a live property held to a maximum the sheet hasn\'t got', (d) => { d.character.live.properties[0].max = 'luck' }, /the sheet has no maximum "luck"/],
    ['a die the app can\'t draw in the tray', (d) => { d.table.dice = ['d7'] }, /table: .*"d7" is not one of/],
    ['an empty stage whose logo has no alt text', (d) => { delete d.table.empty.logo.alt }, /table: empty\.logo\.alt must say/],
    ['an empty stage whose logo is on another site', (d) => { d.table.empty.logo.image = 'https://example.com/a.svg' }, /table: empty\.logo\.image must be the path/],
    ['an empty stage with no colours for dark', (d) => { delete d.table.empty.backdrop.dark }, /table: empty\.backdrop\.dark must list/],
    ['live tokens with no tokens section', (d) => { delete d.tokens }, /tokens: is missing: a live property holds tokens/],
    ['a sheet formula that names nothing', (d) => { d.sheet.maxima[Object.keys(d.sheet.maxima)[0]!] = 'luck + 1' }, /sheet: .*luck/],
    ['a screen that shows no such field', (d) => { d.screen.marks.field = 'luck' }, /screen: .*names luck/],
    ['a play layout with a live value nobody has', (d) => { d.screen.play = [{ type: 'group', title: 'More', blocks: [{ type: 'live', properties: ['luck'] }] }] }, /screen\.play: there is no live property "luck"/],
    ['a play layout with a block the table can\'t draw', (d) => { d.screen.play = [{ type: 'quote', field: 'oath' }] }, /screen: .*play layout can't draw a quote/],
    ['a play layout that shows nothing', (d) => { d.screen.play = [] }, /screen\.play/],
    ['a roller with a tone the app hasn\'t got', (d) => { d.roller.check.degrees[0].tone = 'loud' }, /roller: .*tone must be one of/],
    ['a check at the table that reads no such sheet field', (d) => { d.roller.table.inputs[0].sheet = 'luck' }, /roller.*luck/],
    ['a check at the table weighed on by no such live property', (d) => { d.roller.table.downs[0].live = 'luck' }, /roller.*luck/],
    ['a roll by name the sheet has no number for', (d) => { d.roller.table.rolls[0].value = 'luck' }, /roller\.table\.rolls: the sheet works out no "luck"/],
    ['a roll by name for no Attribute', (d) => { d.roller.table.rolls[0].attribute = 'Luck' }, /roller\.table\.rolls: "Luck" is not one of/],
    ['a landing page whose example hits no target', (d) => { d.about.landing.sample = { title: 'Try', natural: 1, inputs: {}, target: 'Soft' } }, /about\.landing: the sample's target Soft/],
    ['a landing page in a scene the app lacks', (d) => { d.about.landing.dive.scene = 'moon' }, /about\.landing: the app has no scene moon/],
    ['a landing page whose parts are out of order', (d) => { d.about.landing.dive.parts.reverse() }, /about\.landing: the part at .* isn't after/],
    ['a landing page part of no kind the app draws', (d) => { d.about.landing.dive.parts[0].kind = 'film' }, /about\.landing\.dive\.parts\[0\]\.kind: is one of/],
    ['a stat block starting at no tier', (d) => { d.adventure.foe.defaultTier = 'huge' }, /defaultTier: is not one of tiers/],
    ['a tier with no Attribute cap', (d) => { d.adventure.foe.tiers.push('huge') }, /attributeCaps\.max: has one number for each tier: see "huge"/],
    ['a check that starts on a skill nobody has', (d) => { d.adventure.checks.default.skill = 'Napping' }, /default\.skill: is not in skillLists/],
    ['a foe who starts on no step of the ladder', (d) => { d.adventure.attitudes.enemy = 'smitten' }, /attitudes\.enemy: /],
    ['two steps of the ladder with one id', (d) => { d.adventure.attitudes.options[1].id = d.adventure.attitudes.options[0].id }, /is listed twice/],
    ['a rest by no such action', (d) => { d.adventure.rests[0].action = 'nap' }, /rests\[0\]\.action: no action "nap"/],
    ['a rest that needs no such action', (d) => { d.adventure.rests[0].needs = ['nap'] }, /rests\[0\]\.needs: no action "nap"/],
    ['a scene end that clears no such property', (d) => { d.adventure.sceneEnd.clears = { mood: true } }, /sceneEnd\.clears\.mood: is not a live property/],
    ['a scene end that clears no such option', (d) => { d.adventure.sceneEnd.clears = { conditions: ['bored'] } }, /sceneEnd\.clears\.conditions: has no option "bored"/],
    ['a scene end that takes options from a count', (d) => { d.adventure.sceneEnd.clears = { grit: ['some'] } }, /sceneEnd\.clears\.grit: takes true/],
    ['two rests with one id', (d) => { d.adventure.rests[1].id = d.adventure.rests[0].id }, /is listed twice/],
    ['a roll that is only for a turn', (d) => { d.adventure.rolls[0].action = Object.keys(d.actions).find((a) => d.actions[a].timing !== 'any-time') }, /rolls\[0\]\.action: .*outside a turn/],
    ['a library NPC on no step of the ladder', (d) => { d.library.npcs.entries[0].attitude = 'smitten' }, /library\.npcs\.entries\[0\]\.attitude: /],
    ['a library foe of no tier', (d) => { d.library.enemies.entries[0].tier = 'huge' }, /library\.enemies\.entries\[0\]\.tier: is one of/],
    ['a library foe missing a number', (d) => {
      delete d.library.enemies.entries[0][d.adventure.foe.fields.find((f: Obj) => f.type === 'number' && !f.optional).id]
    }, /library\.enemies\.entries\[0\]: needs/],
    ['more of a library foe that isn\'t there', (d) => { d.library.enemies.adds = { nobody: {} } }, /library\.enemies\.adds\.nobody: is no foe/],
    ['more of a library foe with a field no stat block has', (d) => { d.library.enemies.adds = { [d.library.enemies.entries[0].id]: { luck: 1 } } }, /library\.enemies\.adds.*luck/],
    ['two library foes with one id', (d) => { d.library.enemies.entries[1].id = d.library.enemies.entries[0].id }, /is listed twice/],
    ['a migration of a field the sheet hasn\'t got', (d) => { d.migrations.sheet[0].field = 'luck' }, /migrations\.sheet\[0\]: the sheet has no field "luck"/],
    ['a migration to nothing', (d) => { d.migrations.sheet[0].values = { Old: 3 } }, /migrations\.sheet\[0\]\.values\.Old: must be text/],
    ['a pre-made character the sheet wouldn\'t keep', (d) => { d.premade.characters[0].sheet.luck = 3 }, /premade: .*keep luck/],
    ['a pre-made character with no pitch', (d) => { delete d.premade.characters[0].pitch }, /premade\.characters\[0\]: needs "pitch"/],
    ['a game offered with no line to show', (d) => { delete d.about.tagline }, /about: a game that is offered needs a tagline/],
    ['a look with a colour the app hasn\'t got', (d) => { d.about.look = { dark: { sky: '#ffffff' } } }, /about: look\.dark: the app has no colour sky/],
    ['two pre-made characters with one id', (d) => { d.premade.characters[1].id = d.premade.characters[0].id }, /premade\.characters: .* is listed twice/],
    ['a fight whose Sides the rules haven\'t got', (d) => { d.combat.sides = ['x', 'y'] }, /combat\./],
  ]
  it.each(cases)('refuses %s', (_what, edit, found) => {
    expect(check(change(full, edit)).join('\n')).toMatch(found)
  })
})

describe('the pictures a version names: the logo of an empty stage (VTTER-260) and its landing page (VTTER-321)', () => {
  it('are refused when they don\'t ship with the app', () => {
    const parts = section('about').landing.dive.parts as Obj[]
    const n = parts.findIndex((p) => p.kind === 'picture')
    const { image } = section('table').empty.logo
    const { icon } = section('about')
    expect(unshippedImages(full, () => false)).toEqual([
      `table: empty.logo.image: there is no app/public/${image}`,
      `about: icon: there is no app/public/${icon}`,
      `about: landing.dive.parts[${n}].image: there is no app/public/${parts[n].image}`,
    ])
    expect(unshippedImages(full, (path) => path === image || path === icon || path === parts[n].image)).toEqual([])
  })

  it('may be left out, and so may the dice', () => {
    const without = change(full, (d) => { d.table = { empty: { backdrop: d.table.empty.backdrop } }; delete d.about.landing; delete d.about.icon; delete d.about.offered })
    expect(check(without)).toEqual([])
    expect(unshippedImages(without, () => false)).toEqual([])
  })
})

describe('patches', () => {
  it('need a note for a section that changed, but not for layout, wording or upkeep', () => {
    const next = change(full, (d) => { d.notes = [{ text: 'x' }]; d.about.label = 'New'; d.screen.help.topics.name.title = 'x'; d.migrations.rulesVersion = '9'; d.roller.tray = 'New' })
    expect(comparePatches(full, next)).toEqual(['changes "section.roller", but no note is about it'])
    next.notes = [{ about: ['section.roller'], text: 'x' }]
    expect(comparePatches(full, next)).toEqual([])
  })

  it('take a note about the map for everything on it', () => {
    const next = change(full, (d) => { d.notes = [{ text: 'x' }]; d.map.types[0].label = 'New'; d.map.scale = 'New' })
    expect(comparePatches(full, next)).toHaveLength(2)
    next.notes = [{ about: ['section.map'], text: 'x' }]
    expect(comparePatches(full, next)).toEqual([])
  })

  it('never remove or retype what saved data keeps by its id', () => {
    const field = section('sheet').fields[0].id as string
    const live = section('character').live.properties[0].id as string
    const next = change(full, (d) => {
      d.sheet.fields.shift()
      d.character.live.properties[0].type = 'choice'
      d.tokens.colours.shift()
      d.adventure.foe.fields.shift()
    })
    const found = comparePatches(full, next).join('\n')
    expect(found).toContain(`removes "section.sheet.${field}"`)
    expect(found).toContain(`changes the type of "section.character.live.${live}"`)
    expect(found).toMatch(/removes "section\.tokens\./)
    expect(found).toMatch(/removes "section\.adventure\.field\./)
  })

  it('check the sections of the newest version only, the one that runs', () => {
    const old = change(full, (d) => { d.version = '0.0.1'; for (const name of SECTIONS) delete d[name]; d.notes = [{ text: 'x' }] })
    const files = [old, full].map((d) => ({ gameSet: d.gameSet, file: `${d.version}.json`, text: JSON.stringify(d) }))
    const lock = Object.fromEntries(files.map((f) => [`${f.gameSet}@${f.file.replace('.json', '')}`, hashText(f.text)]))
    expect(check(full, { files, lock })).toEqual([])
  })
})

describe('publishing', () => {
  const publish = (draft: GameSetDefinition, parts: Parameters<typeof publishVersion>[3]) => publishVersion(draft, null, { materials: MATERIALS, exists: false }, parts)

  it('copies the settings files in whole', () => {
    const sections = { about: { label: 'Pebblefall' } }
    expect(publish(pebblefall(), { sections }).definition).toEqual({ ...pebblefall(), ...sections })
  })

  it('refuses a section in both the draft and a settings file, and one its check refuses', () => {
    const sections = { about: { label: 'Pebblefall' } }
    expect(publish({ ...pebblefall(), ...sections }, { sections }).problems.join('\n')).toMatch(/about is in the draft and in its settings file/)
    expect(publish(pebblefall(), { sections, check: checkSections }).problems.join('\n')).toMatch(/map: needs "label"/)
  })

  it('folds in the turn order, where the draft\'s own entry wins and a stand-in table is left out', () => {
    const turns = { $comment: 'x', turnOrder: 'card-hands', formulas: { a: '1', b: '2' }, tables: { stand: {} } }
    const { problems } = publish({ ...pebblefall(), turnOrder: undefined } as unknown as GameSetDefinition, { turns })
    expect(problems.join('\n')).not.toMatch(/stand|\$comment/)
  })
})

it('gathers what the newest version holds for each GameSet', () => {
  for (const [id, def] of shipped) for (const [name, value] of Object.entries(gather(root, id))) expect(def[name], `${id} ${name}`).toEqual(value)
})

it('leaves the rules check to checkDefinition, which the app loads without the sections\' readers', () => {
  expect(checkDefinition(change(full, (d) => { d.library = {} }), { materials }).problems).toEqual([])
})

describe('a Game\'s settings (VTTER-220)', () => {
  const [id, setting] = Object.entries(section('character').gameSettings as Obj)[0]!
  const first = Object.keys(setting.options)[0]!

  it.each([
    ['a default that is no option', (d: Obj) => { d.character.gameSettings[id].default = 'gone' }, 'default must be one of its options'],
    ['a number the sheet does not have', (d: Obj) => { d.character.gameSettings[id].shows = { [first]: [{ label: 'X', value: 'gone' }] } }, 'the sheet has no derived number "gone"'],
    ['options the fight does not have', (d: Obj) => { d.character.gameSettings[id].options.more = 'More' }, 'are not those of the Game setting'],
    ['another default than the rules', (d: Obj) => { d.properties[id].default = Object.keys(setting.options)[1] }, 'has a different default'],
    ['a tracker line that asks about no game value', (d: Obj) => { Object.values(d.combat.show as Record<string, Obj[]>)[0]![0]!.when = { game: 'gone', is: 'x' } }, 'is no game property'],
  ])('refuses %s', (_what, edit, says) => {
    expect(check(change(full, edit)).join('\n')).toContain(says)
  })
})
