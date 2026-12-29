/**
 * What is in a version's sections (VTTER-285): the map, the character record, the adventure rules, the sheet and its
 * screen, the roller, the library, migrations, tokens, fights, the table screen's dice and empty stage, the pre-made characters and what the GameSet says about itself. Wherever the app or
 * the API reads a section with checks of its own, this runs that same reader, so the check refuses exactly what they
 * would. `npm run gameset -- check` and `publish` run it. It isn't part of checkDefinition, which the app loads and the
 * readers import from. Nothing here names any one game.
 */
import { landingProblems, offerProblems, type About, type DivePart, type LandingDef } from '../../../../app/src/engine/about.ts'
import { readEmptyStage } from '../../../../app/src/engine/emptyStage.ts'
import { readPieceRules } from '../../../../app/src/engine/pieceRules.ts'
import { readPremade } from '../../../../app/src/engine/premade.ts'
import { readRoller, type RollerDef } from '../../../../app/src/engine/roller.ts'
import { playBlocks, readSheetRules, type SheetRules } from '../../../../app/src/engine/sheetScreen.ts'
import { readSettingsDefinition, type GameSetting } from '../../../../api/src/game-settings.ts'
import { readLiveDefinition, type LiveDefinition } from '../../../../api/src/live-props.ts'
import { readSheetDefinition, type SheetDefinition } from '../../../../api/src/sheet-definition.ts'
import { readTableDice } from '../../../../api/src/free-throws.ts'
import { readTokens, type TokensDef } from '../../../../api/src/tokens.ts'
import { checkCombat } from './combat.ts'
import { booksOf, buildBooks, RULEBOOK } from './books.ts'
import { SECTIONS, type GameSetDefinition } from './schema.ts'
import { checkTokens } from './tokens.ts'

type Obj = Record<string, unknown>
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The sections every GameSet has, and the ones a game played from an adventure needs as well. */
export const REQUIRED = ['map', 'about'] as const
export const REQUIRED_FOR_ADVENTURES = ['character', 'adventure', 'sheet', 'screen'] as const

/** What is wrong with a value, by where it is. */
type Say = (at: string, message: string) => void
type Check = (value: unknown, at: string, say: Say) => void

const text: Check = (v, at, say) => { if (typeof v !== 'string' || !v) say(at, 'must be text') }
/** Text that may be blank. */
const words: Check = (v, at, say) => { if (typeof v !== 'string') say(at, 'must be text') }
const whole: Check = (v, at, say) => { if (!Number.isInteger(v)) say(at, 'must be a whole number') }
const flag: Check = (v, at, say) => { if (typeof v !== 'boolean') say(at, 'must be true or false') }
const any: Check = () => {}
const oneOf = (options: readonly string[]): Check => (v, at, say) => {
  if (!options.includes(v as string)) say(at, `is one of ${options.join(', ')}`)
}
const list = (each: Check, least = 0): Check => (v, at, say) => {
  if (!Array.isArray(v) || v.length < least) return say(at, `must be a list${least ? ` of ${least} or more` : ''}`)
  v.forEach((entry, n) => each(entry, `${at}[${n}]`, say))
}
const byName = (each: Check): Check => (v, at, say) => {
  if (!isObject(v)) return say(at, 'must be an object')
  for (const [name, entry] of Object.entries(v)) each(entry, `${at}.${name}`, say)
}
/** An object with these keys and no others. A key written `name?` may be left out. */
const shape = (keys: Record<string, Check>): Check => (v, at, say) => {
  if (!isObject(v)) return say(at, 'must be an object')
  for (const key of Object.keys(v)) if (!Object.hasOwn(keys, key) && !Object.hasOwn(keys, `${key}?`)) say(at, `unknown key "${key}"`)
  for (const [name, check] of Object.entries(keys)) {
    const key = name.replace(/\?$/, '')
    if (v[key] !== undefined) check(v[key], `${at}.${key}`, say)
    else if (name === key) say(at, `needs "${key}"`)
  }
}
const differentIds = (rows: unknown, at: string, say: Say) => {
  const ids = (Array.isArray(rows) ? rows : []).map((row) => (isObject(row) ? row.id : undefined))
  ids.forEach((id, n) => { if (ids.indexOf(id) !== n) say(at, `"${String(id)}" is listed twice`) })
}

const levels = shape({ min: whole, max: whole })
const point = shape({ title: text, body: text })
const number: Check = (v, at, say) => { if (typeof v !== 'number' || !Number.isFinite(v)) say(at, 'must be a number') }

/** One stretch of a landing page that scrolls through a scene. What each kind holds. */
const DIVE_PARTS: Record<DivePart['kind'], Check> = {
  panels: shape({ kind: text, at: number, items: list(point, 1) }),
  line: shape({ kind: text, at: number, title: text, 'body?': text }),
  card: shape({ kind: text, at: number, corner: text, 'red?': flag, title: text, body: text }),
  columns: shape({ kind: text, at: number, items: list(shape({ title: text, points: list(point, 1) }), 1) }),
  picture: shape({ kind: text, at: number, image: text, alt: text, width: whole, height: whole, title: text, body: text }),
}
const divePart: Check = (v, at, say) => {
  const kind = isObject(v) ? v.kind : undefined
  if (typeof kind !== 'string' || !Object.hasOwn(DIVE_PARTS, kind)) return say(`${at}.kind`, `is one of ${Object.keys(DIVE_PARTS).join(', ')}`)
  DIVE_PARTS[kind as DivePart['kind']](v, at, say)
}

const ABOUT = shape({
  label: text, 'rulesVersion?': text, 'slice?': text, 'tagline?': text, 'icon?': text, 'offered?': flag,
  'look?': shape({ 'light?': byName(text), 'dark?': byName(text) }),
  'landing?': shape({
    title: text, lead: text, callToAction: text, 'dive?': shape({ scene: text, cue: text, parts: list(divePart, 1) }),
    'eyebrow?': text, 'pillars?': list(shape({ icon: text, title: text, body: text })), 'features?': list(point),
    'sample?': shape({ title: text, natural: whole, inputs: byName(shape({ label: text, value: whole })), target: text, 'tokens?': whole }),
  }),
})

/** The keys each reader takes. What is in them is the reader's to check. */
const CHARACTER = shape({
  'leftPlay?': shape({ causes: list(shape({ id: text, label: text }), 1) }), 'party?': shape({ recommendedMax: whole, why: text }),
  'gameSettings?': byName(any), live: shape({ properties: list(any) }), table: shape({ properties: list(any) }),
})
const SHEET = shape({
  rulesVersion: text, levels, fields: list(any, 1), 'picks?': list(any), 'constants?': byName(any), 'maxima?': byName(text), 'derived?': byName(text),
  'summary?': list(text), 'create?': list(any), 'guide?': byName(any), 'actions?': byName(any), 'equipment?': byName(any),
})
const SCREEN = shape({
  view: shape({ identity: any, columns: any }), edit: shape({ identity: any, columns: any }), help: shape({ 'for?': any, topics: byName(any) }),
  'values?': byName(any), 'columns?': byName(any), 'marks?': any, 'items?': byName(any), 'play?': list(any, 1),
})
const ROLLER = shape({ check: byName(any), 'bets?': shape({ wins: any, rides: any, colours: any }), 'table?': byName(any), tray: text })

const PREMADE = shape({
  characters: list(shape({ id: text, pitch: text, 'tag?': text, 'portrait?': text, sheet: byName(any), 'adds?': byName(list(words, 1)) }), 1),
})

/** A cover's colour, dark enough that its pale words read at 4.5 to 1 or better. */
const cover: Check = (value, at, say) => {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) return say(at, 'must be a colour such as "#5b2a1e"')
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  if (0.2126 * r + 0.7152 * g + 0.0722 * b > 0.14) say(at, 'is too light for the pale words on a cover')
}
const BOOK = {
  'blurb?': text, 'colour?': cover, 'warning?': shape({ tag: text, title: text, body: text }), 'called?': list(text, 1), 'note?': text,
  files: list(shape({ file: text, 'title?': text }), 1), 'omit?': list(text),
  'start?': list(shape({ 'corner?': text, 'red?': flag, title: text, body: text, anchor: text }), 1),
  'lookups?': list(shape({ label: text, anchor: text }), 1),
}
const RULES = shape({ 'title?': text, ...BOOK })
const BOOKS = shape({ books: list(shape({ id: text, title: text, ...BOOK }), 1) })

const NUMBERS = byName(whole)
const RENAMES = byName(text)

/** A foe's stat block: its tiers, its Attribute caps by tier, and the fields the GameSet gives it. */
const STAT_BLOCK: Check = (block, at, say) => {
  shape({
    tiers: list(text, 1), defaultTier: text, attributeCaps: shape({ min: whole, max: NUMBERS, npcMax: whole }), 'help?': text, 'attributesHelp?': text,
    fields: list(shape({
      id: text, label: text, type: oneOf(['number', 'text', 'lines']), 'min?': whole, 'max?': whole, 'optional?': flag, 'default?': any, 'item?': text,
    })),
  })(block, at, say)
  if (!isObject(block)) return
  const tiers = Array.isArray(block.tiers) ? block.tiers as string[] : []
  if (!tiers.includes(block.defaultTier as string)) say(`${at}.defaultTier`, 'is not one of tiers')
  const caps = isObject(block.attributeCaps) && isObject(block.attributeCaps.max) ? block.attributeCaps.max : {}
  for (const tier of new Set([...tiers, ...Object.keys(caps)])) {
    if (!tiers.includes(tier) || !Object.hasOwn(caps, tier)) say(`${at}.attributeCaps.max`, `has one number for each tier: see "${tier}"`)
  }
  differentIds(block.fields, `${at}.fields`, say)
}

/** The steps an NPC's feelings go through, and from which one it can fight beside a character. */
const ATTITUDES: Check = (v, at, say) => {
  const steps = (isObject(v) && Array.isArray(v.options) ? v.options : []).map((o) => (isObject(o) ? String(o.id) : ''))
  shape({
    options: list(shape({ id: text, label: text }), 2), default: oneOf(steps), enemy: oneOf(steps),
    'allies?': shape({ from: oneOf(steps), perCharacter: whole }),
  })(v, at, say)
  if (isObject(v)) differentIds(v.options, `${at}.options`, say)
}

/** The rests and rolls between fights (VTTER-232): each runs actions of the version, on a character of the combat section. */
function between(section: Obj, def: GameSetDefinition, say: Say) {
  if (section.rests === undefined && section.rolls === undefined) return
  if (!isObject(def.combat)) say('adventure.rests', 'need the combat section, which says how a character becomes an Entity')
  const actions = isObject(def.actions) ? def.actions as Record<string, unknown> : {}
  const check = (name: unknown, at: string) => {
    const action = typeof name === 'string' && Object.hasOwn(actions, name) ? actions[name] : undefined
    if (!isObject(action)) say(at, `no action "${String(name)}" in the version`)
    else if (action.timing !== 'any-time') say(at, `"${String(name)}" can't be taken outside a turn`)
  }
  const rows = (key: string) => (Array.isArray(section[key]) ? section[key] as unknown[] : []).filter(isObject)
  rows('rests').forEach((rest, n) => {
    check(rest.action, `adventure.rests[${n}].action`)
    for (const need of Array.isArray(rest.needs) ? rest.needs : []) check(need, `adventure.rests[${n}].needs`)
  })
  rows('rolls').forEach((roll, n) => check(roll.action, `adventure.rolls[${n}].action`))
  differentIds(section.rests, 'adventure.rests', say)
}

/** What is over once a scene ends (VTTER-156): options of the character section's live properties, or all of one. */
function sceneEnd(section: Obj, def: GameSetDefinition, say: Say) {
  const { sceneEnd: rule } = section
  if (!isObject(rule) || !isObject(rule.clears)) return
  const { live } = (isObject(def.character) ? def.character : {}) as { live?: unknown }
  const props = (isObject(live) && Array.isArray(live.properties) ? live.properties : []).filter(isObject)
  for (const [id, what] of Object.entries(rule.clears)) {
    const at = `adventure.sceneEnd.clears.${id}`
    const prop = props.find((p) => p.id === id)
    if (!prop) { say(at, 'is not a live property of a character'); continue }
    if (what === true) continue
    if (!Array.isArray(what) || (prop.type !== 'set' && prop.type !== 'list')) { say(at, 'takes true, or options of a set or a list'); continue }
    const options = (Array.isArray(prop.options) ? prop.options : []).map((o) => (isObject(o) ? o.id : o))
    for (const o of what) if (!options.includes(o)) say(at, `has no option "${String(o)}"`)
  }
}

function adventure(section: Obj, def: GameSetDefinition, say: Say) {
  const attributes = Array.isArray(section.attributes) ? section.attributes as string[] : []
  shape({
    levels, attributes: list(text),
    checks: shape({
      skillLists: list(list(text)), 'attributeOnly?': flag, difficulties: list(shape({ name: text, dc: whole }), 1),
      default: shape({ attribute: oneOf(attributes), skill: text, difficulty: text }),
    }),
    foe: STAT_BLOCK, 'attitudes?': ATTITUDES,
    'rests?': list(shape({ id: text, label: text, 'help?': text, action: text, 'answers?': byName(any), 'asks?': byName(text), 'needs?': list(text) })),
    'rolls?': list(shape({ action: text, label: text, 'help?': text })),
    'sceneEnd?': shape({ clears: byName(any), 'help?': text }),
  })(section, 'adventure', say)
  between(section, def, say)
  sceneEnd(section, def, say)
  const { checks } = section
  if (!isObject(checks) || !isObject(checks.default)) return
  const skills = [checks.skillLists].flat(2)
  const difficulties = (Array.isArray(checks.difficulties) ? checks.difficulties : []).map((d: unknown) => (isObject(d) ? d.name : d))
  if (!skills.includes(checks.default.skill)) say('adventure.checks.default.skill', 'is not in skillLists')
  if (!difficulties.includes(checks.default.difficulty)) say('adventure.checks.default.difficulty', 'is not one of difficulties')
}

type StatField = { id: string; type: string; optional?: boolean }
/** The adventure section's stat block, as far as it can be read. */
function statBlock(def: GameSetDefinition): { tiers: string[]; fields: StatField[] } {
  const { foe: block } = (isObject(def.adventure) ? def.adventure : {}) as { foe?: unknown }
  const rows = (key: string) => (isObject(block) && Array.isArray(block[key]) ? block[key] as unknown[] : [])
  return { tiers: rows('tiers') as string[], fields: rows('fields').filter(isObject) as unknown as StatField[] }
}

const attitudesIn = (rules: Obj): string[] =>
  (isObject(rules.attitudes) && Array.isArray(rules.attitudes.options) ? rules.attitudes.options : []).flatMap((o) => (isObject(o) ? [String(o.id)] : []))

/** Ready-made foes in the adventure section's own stat block, and NPCs. */
function library(section: Obj, def: GameSetDefinition, say: Say) {
  const rules = isObject(def.adventure) ? def.adventure : undefined
  if (!rules) return say('library', 'needs the adventure section, whose stat block its foes are written in')
  const attributes = shape(Object.fromEntries((Array.isArray(rules.attributes) ? rules.attributes : []).map((name) => [String(name).toLowerCase(), whole])))
  const { tiers, fields } = statBlock(def)
  const field = ({ type, optional }: StatField): Check => {
    const check = type === 'number' ? whole : type === 'lines' ? list(text) : text
    return (v, at, s) => { if (!(optional && v === null)) check(v, at, s) }
  }
  // A blank number is null; any other optional field may be left out.
  const stats = (some: StatField[]) => Object.fromEntries(some.map((f) => [f.optional && f.type !== 'number' ? `${f.id}?` : f.id, field(f)]))
  const added = shape(Object.fromEntries(fields.map((f) => [`${f.id}?`, field(f)])))
  const enemies = isObject(section.enemies) ? section.enemies : {}
  const adds = isObject(enemies.adds) ? enemies.adds : {}
  shape({
    enemies: shape({ hint: text, 'adds?': shape(Object.fromEntries(Object.keys(adds).map((id) => [id, added]))), entries: list(shape({
      id: text, name: text, tier: oneOf(tiers), attributes, levelMin: whole, levelMax: whole, tags: list(text),
      ...stats(fields),
    })) }),
    npcs: shape({ hint: text, entries: list(shape({
      id: text, name: text, role: words, attitude: oneOf(attitudesIn(rules)), attributes, description: words, secret: words, tags: list(text),
    })) }),
  })(section, 'library', say)
  const known = (Array.isArray(enemies.entries) ? enemies.entries : []).map((e) => (isObject(e) ? e.id : undefined))
  for (const id of Object.keys(adds)) if (!known.includes(id)) say(`library.enemies.adds.${id}`, 'is no foe of the library')
  for (const key of ['enemies', 'npcs']) if (isObject(section[key])) differentIds(section[key].entries, `library.${key}.entries`, say)
}

/** What saved data reads as after a rename. Every field it names is one the sheet or the stat block has. */
function migrations(section: Obj, def: GameSetDefinition, sheet: SheetDefinition | undefined, say: Say) {
  const texts = shape(Object.fromEntries(statBlock(def).fields.filter((f) => f.type === 'text').map((f) => [`${f.id}?`, RENAMES])))
  const line: Check = (v, at, s) => { if (v !== null) text(v, at, s) }
  shape({
    'rulesVersion?': text,
    'sheet?': list(shape({ field: text, 'column?': text, 'where?': RENAMES, 'lines?': flag, 'when?': RENAMES, values: RENAMES })),
    'foes?': byName(shape({ name: text, lines: byName(line), 'texts?': texts })),
    'anyFoe?': RENAMES, 'anyFoeTexts?': texts, 'foeAttributes?': list(text),
  })(section, 'migrations', say)
  const steps = Array.isArray(section.sheet) ? section.sheet.filter(isObject) : []
  steps.forEach((step, n) => {
    const field = sheet?.fields.find((f) => f.id === step.field)
    if (!field) say(`migrations.sheet[${n}]`, `the sheet has no field "${String(step.field)}"`)
    else if (step.column !== undefined && !field.columns.some((c) => c.id === step.column)) say(`migrations.sheet[${n}]`, `${field.id} has no column "${String(step.column)}"`)
  })
}

/** The pictures a version names that don't ship with the app. `ships` says whether a path in app/public does. */
export function unshippedImages(def: GameSetDefinition, ships: (path: string) => boolean): string[] {
  const about = def.about as About | undefined
  const parts = about?.landing?.dive?.parts ?? []
  return [
    ['table: empty.logo.image', readEmptyStage(def.table).logo?.image],
    ['about: icon', about?.icon],
    ...parts.map((p, n) => [`about: landing.dive.parts[${n}].image`, p.kind === 'picture' ? p.image : undefined]),
  ].flatMap(([at, image]) => (image === undefined || ships(image) ? [] : [`${at}: there is no app/public/${image}`]))
}

/** What is wrong with a version's sections, or nothing. The version's rules are checkDefinition's. */
export function checkSections(def: GameSetDefinition): string[] {
  const problems: string[] = []
  const say: Say = (at, message) => problems.push(at ? `${at}: ${message}` : message)
  const id = def.gameSet
  const part = (name: (typeof SECTIONS)[number]) => (isObject(def[name]) ? def[name] : undefined)
  /** Runs one of the app's or API's readers, which throw at what they can't use. */
  const using = <T>(name: string, read: () => T): T | undefined => {
    try {
      return read()
    } catch (error) {
      say(name, (error as Error).message)
      return undefined
    }
  }

  const needed: readonly string[] = [...REQUIRED, ...(def.playedFrom?.includes('adventure') ? REQUIRED_FOR_ADVENTURES : [])]
  for (const name of needed) if (def[name] === undefined) say(name, 'is missing: every GameSet played this way has one')

  const [map, about, character, sheet, screen, roller, tokens, combat] =
    [part('map'), part('about'), part('character'), part('sheet'), part('screen'), part('roller'), part('tokens'), part('combat')]

  if (map) {
    for (const key of ['label', 'movement', 'types']) if (map[key] === undefined) say('map', `needs "${key}", so a map can be made for it`)
    if (map.pieces !== undefined) using('map', () => readPieceRules(map.pieces))
  }

  let sheetDef: SheetDefinition | undefined
  if (sheet) {
    SHEET(sheet, 'sheet', say)
    sheetDef = using('sheet', () => readSheetDefinition(id, sheet))
  }
  let screenRules: SheetRules | undefined
  if (screen) {
    SCREEN(screen, 'screen', say)
    if (!sheet) say('screen', 'needs the sheet section it draws')
    else if (sheetDef) screenRules = using('screen', () => readSheetRules(sheetDef, sheet, screen))
  }

  let live: LiveDefinition | undefined
  let settings: GameSetting[] = []
  if (character) {
    CHARACTER(character, 'character', say)
    live = using('character', () => readLiveDefinition(id, character as unknown as Parameters<typeof readLiveDefinition>[1]))
    for (const p of live?.character ?? []) {
      if (p.max !== undefined && !(sheetDef && Object.hasOwn(sheetDef.maxima, p.max))) say(`character.live.${p.id}`, `the sheet has no maximum "${p.max}"`)
    }
    // The docked sheet draws live values by id, and one that isn't there would leave a hole at the table.
    for (const b of playBlocks(screenRules?.play ?? [])) {
      if (b.type !== 'live') continue
      for (const p of b.properties) if (live && !live.character.some((x) => x.id === p)) say('screen.play', `there is no live property "${p}"`)
    }
    settings = using('character', () => readSettingsDefinition(character.gameSettings)) ?? []
    for (const s of settings) {
      for (const { value } of Object.values(s.shows).flat()) {
        if (!(sheetDef && Object.hasOwn(sheetDef.derived, value))) say(`character.gameSettings.${s.id}`, `the sheet has no derived number "${value}"`)
      }
    }
    if (!tokens && [...(live?.character ?? []), ...(live?.table ?? [])].some((p) => p.type === 'tokens')) say('tokens', 'is missing: a live property holds tokens')
  }

  let tokensDef: TokensDef | undefined
  if (tokens) {
    const before = problems.length
    checkTokens(tokens, { character, sheet, roller, ...(isObject(def.actions) ? { actions: def.actions } : {}) }, (at, message) => say(at ? `tokens.${at}` : 'tokens', message))
    if (problems.length === before && live) tokensDef = using('tokens', () => readTokens(id, tokens, live))
  }

  let rollerDef: RollerDef | undefined
  if (roller) {
    ROLLER(roller, 'roller', say)
    // With no tokens the reader must be told so, or it would look for the running version's.
    rollerDef = using('roller', () => readRoller(id, roller, tokensDef ?? null))
    const at = rollerDef?.table
    if (at) {
      // What a check at the table reads of the other sections (VTTER-228).
      const rules = part('adventure')
      if (!rules) say('roller.table', 'needs the adventure section, which lists what a check may name')
      const names = (rules && Array.isArray(rules.attributes) ? rules.attributes : []) as unknown[]
      for (const i of at.inputs) {
        const field = sheetDef?.fields.find((f) => f.id === i.sheet)
        if (field?.type !== 'numbers' && field?.type !== 'ranks') say(`roller.table.inputs.${i.id}`, `the sheet has no numbers "${i.sheet}"`)
      }
      for (const r of at.rolls) {
        if (sheetDef && !Object.hasOwn(sheetDef.derived, r.value)) say('roller.table.rolls', `the sheet works out no "${r.value}"`)
        if (names.includes(r.name)) say('roller.table.rolls', `"${r.name}" is an attribute already`)
        if (r.attribute !== undefined && !names.includes(r.attribute)) say('roller.table.rolls', `"${r.attribute}" is not one of the adventure section's attributes`)
      }
      for (const d of at.downs) {
        const prop = live?.character.find((p) => p.id === d.live)
        if (prop?.type !== (d.attribute === undefined ? 'list' : 'count')) say('roller.table.downs', `no live ${d.attribute === undefined ? 'list' : 'count'} "${d.live}" in character.json`)
        if (d.attribute !== undefined && !names.includes(d.attribute)) say('roller.table.downs', `"${d.attribute}" is not one of the adventure section's attributes`)
      }
    }
  }
  if (about) {
    const before = problems.length
    ABOUT(about, 'about', say)
    if (problems.length === before) for (const problem of offerProblems(about as unknown as About)) say('about', problem)
    if (about.landing !== undefined && problems.length === before) {
      for (const problem of landingProblems(about.landing as LandingDef, rollerDef)) say('about.landing', problem)
    }
  }

  const table = part('table')
  if (table) {
    shape({ 'dice?': any, 'empty?': any })(table, 'table', say)
    using('table', () => readTableDice(table))
    using('table', () => readEmptyStage(table))
  }

  const premade = part('premade')
  if (premade) {
    const before = problems.length
    PREMADE(premade, 'premade', say)
    differentIds(premade.characters, 'premade.characters', say)
    if (!sheet) say('premade', 'needs the sheet section its characters are written in')
    else if (sheetDef && problems.length === before) using('premade', () => readPremade(premade, sheetDef))
  }

  if (part('rulebook')) RULES(part('rulebook'), 'rulebook', say)
  const books = part('books')
  if (books) {
    BOOKS(books, 'books', say)
    differentIds(books.books, 'books.books', say)
    for (const [i, book] of (Array.isArray(books.books) ? books.books : []).entries()) {
      if (!isObject(book) || typeof book.id !== 'string') continue
      if (!/^[a-z0-9][a-z0-9-]*$/.test(book.id)) say(`books.books[${i}].id`, 'is its address, so it has small letters, digits and dashes only')
      if (book.id === RULEBOOK) say(`books.books[${i}].id`, 'is the rulebook\'s, which has a file of its own')
    }
  }

  if (part('adventure')) adventure(part('adventure')!, def, say)
  if (part('library')) library(part('library')!, def, say)
  if (part('migrations')) migrations(part('migrations')!, def, sheetDef, say)
  if (combat) {
    const ids = { character: (live?.character ?? []).map((p) => p.id), table: (live?.table ?? []).map((p) => p.id) }
    checkCombat(combat, { version: def, live: ids }, (at, message) => say(at ? `combat.${at}` : 'combat', message))
    // A fight takes a Game setting's value as it is, so the two offer the same and start at the same.
    for (const [n, setup] of (Array.isArray(combat.setup) ? combat.setup : []).entries()) {
      const setting = isObject(setup) ? settings.find((s) => s.id === setup.game) : undefined
      if (!setting) continue
      const options = isObject((setup as Obj).options) ? Object.keys((setup as Obj).options as Obj) : []
      if (setting.options.length !== options.length || !setting.options.every((o) => options.includes(o.id))) say(`combat.setup.${n}.options`, `are not those of the Game setting "${setting.id}"`)
      if (setting.anyTime) say(`character.gameSettings.${setting.id}`, 'sets up a fight, so it can\'t change at any time')
      const decl = isObject(def.properties) ? def.properties[setting.id] : undefined
      if (!isObject(decl) || decl.default !== setting.default) say(`character.gameSettings.${setting.id}`, 'has a different default from the game property it sets')
    }
  }
  return problems
}

/** Every address the sheet's help can link to (VTTER-316), by its topic: one written out, or a column that holds one for each row of a pick. */
function ruleAnchors(screen: Obj): { topic: string; anchor: string }[] {
  const at = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((o, key) => (isObject(o) && Object.hasOwn(o, key) ? o[key] : undefined), v)
  return Object.entries((at(screen, 'help', 'topics') ?? {}) as Obj).flatMap(([topic, t]) => {
    const anchor = at(t, 'rule', 'anchor')
    if (anchor === undefined) return []
    return [anchor].flat().map((line) => String(isObject(line) ? line.text : line)).flatMap((line) => {
      const [, pick, column] = /^\{(\w+)\.(\w+)\}$/.exec(line) ?? []
      const rows = pick && column ? at(screen, 'columns', pick, column) : undefined
      return (isObject(rows) ? Object.values(rows).map(String) : [line]).map((a) => ({ topic, anchor: a }))
    })
  })
}

/**
 * What is wrong with a version's books against the files they name (VTTER-315), which aren't in the version: a file or
 * heading that isn't there, a writer's note that a reader would see, or a link in the sheet's help to a section the
 * rulebook doesn't have. `read` gives a file of the repo, or null.
 */
export function bookProblems(def: GameSetDefinition, read: (path: string) => string | null): string[] {
  const built = buildBooks(booksOf({ rulebook: def.rulebook, books: def.books }), read)
  const rulebook = built.find((b) => b.id === RULEBOOK)?.book
  const addresses = new Set(rulebook?.chapters.flatMap((c) => [c.id, ...c.sections.map((s) => `${c.id}/${s.id}`)]))
  const lost = ruleAnchors(isObject(def.screen) ? def.screen : {}).filter(({ anchor }) => !addresses.has(anchor))
  return [
    ...built.flatMap(({ id, problems }) => problems.map((problem) => `${id}: ${problem}`)),
    ...lost.map(({ topic, anchor }) => `screen: help.topics.${topic}.rule: ${rulebook ? `the rulebook has no "${anchor}"` : 'there is no rulebook to link to'}`),
  ]
}
