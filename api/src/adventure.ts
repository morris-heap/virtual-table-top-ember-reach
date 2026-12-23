// A user-written adventure (data/adventure.json) and its validation. Adventures are private to their
// owner for now: only visibilities listed in `liveVisibilities` are accepted (sharing comes with VTTER-72/73).
// An adventure is written for one GameSet (VTTER-248), fixed once made. What its checks may name and the fields of
// its foe stat blocks come from that GameSet's adventure rules (data/gamesets/<id>/adventure.json): this file names
// no game.
import adventureData from '../../data/adventure.json'
import mapData from '../../data/map.json'
import { adventureRulesOf, type AdventureRules, type FoeField } from './gameset.ts'
import { migrateAdventure, migrateScene } from './migrate.ts'
import { fail, int, list, obj, oneOf, text } from './sheet.ts'

const { lineMax, nameMax, maxTraits } = adventureData.limits

const { limits } = adventureData

/** The GameSet an adventure is for when it names none: every adventure saved before VTTER-248, and the built-ins. */
export const DEFAULT_ADVENTURE_GAMESET: string = mapData.defaultGameSet

/** The GameSet an adventure is for: its own, or the default for one saved before adventures named one. */
export const gameSetOfAdventure = (a: { gameSet?: string }) => a.gameSet ?? DEFAULT_ADVENTURE_GAMESET

/** A foe's or NPC's Attributes, keyed by the GameSet's Attribute names in lowercase (rules/gm-guide.md §2.1). */
export type FoeAttributes = Record<string, number>

/** The value of one of a foe block's GameSet fields: a number (or null when optional and blank), text or lines. */
export type FoeValue = number | string | string[] | null

/** The stored key of each of a GameSet's Attributes. */
export const attributeKeys = (rules: Pick<AdventureRules, 'attributes'>) => rules.attributes.map(a => a.toLowerCase())

/** The API takes any value up to the largest tier cap; the editor warns above a tier's own cap (decision 2026-12-18). */
export const attributeCeiling = (rules: Pick<AdventureRules, 'foe'>) =>
  Math.max(rules.foe.attributeCaps.npcMax, ...Object.values(rules.foe.attributeCaps.max))

export interface Scene {
  /** Stable id chosen by the client, unique within the adventure. */
  id: string
  title: string
  type: string
  /** What the GM reads out. Never sent to a player at a GM's table; a solo player reads it themselves (VTTER-221). */
  readAloud: string
  /** Never sent to a player. A scene saved with one `text` field has it here (migrateScene). */
  gmNotes: string
  /** Checks the GM calls in one click (VTTER-228). Their DCs are GM-only. */
  checks: SceneCheck[]
  /** GM-only until the GM hands them out. */
  rewards: SceneReward[]
  /** Enemies in this scene: an id from the adventure's `enemies`, and how many. */
  enemies: SceneEnemy[]
  /** Ids from the adventure's `npcs`. Which NPCs are present is GM-only until revealed. */
  npcs: string[]
  /** What the stage shows when the GM moves to this scene: one map, one image, a slide deck, or nothing. */
  stage: StageItem
}

export interface SceneEnemy { id: string; count: number }

export interface SceneCheck {
  id: string
  /** A short line for the GM, like "Spot the loose plank". */
  label: string
  /** An Attribute as data/core.json names it ("Wits"). */
  attribute: string
  /** A skill from data/character.json, or '' for an Attribute-only Test. */
  skill: string
  /** One of data/core.json `difficulties`. */
  dc: number
  kind: 'single' | 'group' | 'contest'
}

export interface SceneReward { id: string; kind: 'treasure' | 'item' | 'note'; text: string }

/** A map: one of the author's own by bare UUID, or one that ships with the game by its id (VTTER-225). */
export interface MapRef { source: 'own' | 'builtin'; id: string }

/** The shape of a built-in map's id, never a UUID, so an id alone says which sort it is. Which exist is the API's to check. */
export const isBuiltInMapId = (id: string): boolean => /^[a-z0-9][a-z0-9-]{0,39}$/.test(id) && !UUID.test(id)

export type StageItem =
  | { kind: 'none' }
  | { kind: 'map'; map: MapRef }
  | { kind: 'image'; imageId: string }
  | { kind: 'slides'; imageIds: string[] }

/** The images a scene's stage shows, in order: one image is a deck of one (VTTER-223). Empty for a map or nothing. */
export function stageImageIds(scene: Pick<Scene, 'stage'>): string[] {
  const s = scene.stage
  return s?.kind === 'image' ? [s.imageId] : s?.kind === 'slides' ? s.imageIds : []
}

/** The map a scene's stage shows, or null. */
export function stageMapId(scene: Pick<Scene, 'stage'>): string | null {
  return scene.stage?.kind === 'map' ? scene.stage.map.id : null
}

/**
 * A foe stat block (rules/gm-guide.md §2). Its own fields (the GameSet's `foe.fields`) are stored as top-level keys,
 * so a block saved before VTTER-248 reads exactly as it did.
 */
export type Enemy = {
  id: string
  name: string
  tier: string
  attributes: FoeAttributes
} & { [field: string]: FoeValue | FoeAttributes }

export interface Npc {
  id: string
  name: string
  role: string
  attitude: string
  attributes: FoeAttributes
  description: string
  /** What only the GM knows. */
  secret: string
}

/**
 * A count the adventure keeps, such as a danger drawing near (VTTER-232). It is GM-only: it starts at 0, a rest moves it by
 * what `rests` says for that rest's id, the end of a scene by `sceneEnd`, and `notes` are what happens as it gets there.
 */
export interface AdventureCounter {
  id: string
  label: string
  max: number
  rests: Record<string, number>
  /** How far the end of a scene moves it (VTTER-156). */
  sceneEnd?: number
  notes: { at: number; text: string }[]
}

/** A game's value as an adventure may name it. */
export type PromptValue = number | string | boolean

/**
 * When a prompt shows: everything it names must hold. The ids are the adventure's own (`scene`, `counter`, `foe.id`) or its
 * GameSet's (conditions and values), and one that names nothing real never shows. All but `scene` and `counter` need a fight.
 */
export interface PromptWhen {
  scene?: string
  /** The adventure's counter has got to `from`. */
  counter?: { id: string; from: number }
  /** From this round of the fight on. */
  round?: number
  /** Comes back at each round, after someone has put it away. */
  everyRound?: true
  /** One of these foes is in the fight, and all of this is true of that one. */
  foe?: { id: string; turn?: true; has?: string; lacks?: string; is?: Record<string, PromptValue> }
  /** Some characters in the fight have this condition. */
  character?: { has: string }
  /** Values of the whole fight. */
  game?: Record<string, PromptValue>
}

/**
 * A rule of the adventure's own that the app shows when it matters and a person carries out (VTTER-231). The GM's alone,
 * unless `to` shows it to everyone, or to the player of each character it is about: then the author words it for players.
 */
export interface AdventurePrompt {
  id: string
  title: string
  text: string
  to?: 'everyone' | 'character'
  /** A few words on the token of each character it is about. Every member sees them. */
  mark?: string
  when: PromptWhen
}

export interface AdventureDraft {
  /** The GameSet it is written for (VTTER-248), fixed once made. */
  gameSet: string
  title: string
  summary: string
  levelMin: number
  levelMax: number
  visibility: string
  scenes: Scene[]
  hooks: string[]
  enemies: Enemy[]
  npcs: Npc[]
  /** Absent means none. */
  counters?: AdventureCounter[]
  /** Absent means none. */
  prompts?: AdventurePrompt[]
}

/** An image of an adventure (VTTER-223). The API makes the id; the name is for the author alone, since it can give a secret away. */
export interface AdventureImage { id: string; name: string }

export interface AdventureRecord extends AdventureDraft {
  id: string
  /** Changed only by the image routes, never by a save of the adventure. Absent means none. */
  images?: AdventureImage[]
  ownerId: string
  createdAt: string
  updatedAt: string
}

/** What a player at a GM's table may read of the adventure (VTTER-237): its title, level range and summary. */
export interface PlayerAdventureView {
  title: string
  summary: string
  levelMin: number
  levelMax: number
}

/**
 * A player's view of an adventure in a Game. Named field by field, never a spread with fields deleted, so scenes,
 * hooks, NPCs (and their secrets), foes and anything added to adventures later stay with the GM.
 */
export function playerViewOfAdventure(a: Pick<AdventureDraft, 'title' | 'summary' | 'levelMin' | 'levelMax'>): PlayerAdventureView {
  return { title: a.title, summary: a.summary, levelMin: a.levelMin, levelMax: a.levelMax }
}

/** `gameSet` is absent on an adventure saved before VTTER-248: the default one. */
export type AdventureSummary = Pick<AdventureRecord, 'id' | 'title' | 'summary' | 'levelMin' | 'levelMax' | 'visibility' | 'updatedAt'> & { gameSet?: string }

const SCENE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/

function ids(prefix: string, items: { id: string }[]) {
  const seen = new Set<string>()
  items.forEach((x, i) => {
    if (seen.has(x.id)) fail(`${prefix}[${i}].id "${x.id}" is used twice`)
    seen.add(x.id)
  })
}
function parseId(v: unknown, field: string): string {
  const id = text(v, field, { min: 1, max: 40 })
  if (!SCENE_ID.test(id)) fail(`${field} must be lowercase letters, digits and dashes`)
  return id
}
/** One whole number per GameSet Attribute; a missing object or Attribute is 0, so blocks saved before VTTER-180 parse. */
function parseAttributes(v: unknown, field: string, rules: AdventureRules): FoeAttributes {
  const o = v === undefined || v === null ? {} : obj(v, field)
  const out: FoeAttributes = {}
  const ceiling = attributeCeiling(rules)
  for (const a of attributeKeys(rules)) out[a] = int(o[a], `${field}.${a}`, rules.foe.attributeCaps.min, ceiling, 0)
  return out
}
const lines = (v: unknown, field: string) => list(v, field, maxTraits).map((t, i) => text(t, `${field}[${i}]`, { min: 1, max: lineMax }))

/** One of the GameSet's foe fields, by its type. A number is required unless it is `optional` (then blank is null). */
function parseFoeField(v: unknown, field: string, def: FoeField): FoeValue {
  switch (def.type) {
    case 'number':
      if (def.optional && (v === undefined || v === null)) return null
      return int(v, field, def.min ?? 0, def.max ?? Number.MAX_SAFE_INTEGER)
    case 'text': return text(v, field, { max: def.max ?? lineMax })
    case 'lines': return lines(v, field)
  }
}

function parseEnemies(v: unknown, rules: AdventureRules): Enemy[] {
  const out = list(v, 'enemies', limits.maxEnemies).map((e, i): Enemy => {
    const f = `enemies[${i}]`
    const o = obj(e, f)
    const enemy: Enemy = {
      id: parseId(o.id, `${f}.id`),
      name: text(o.name, `${f}.name`, { min: 1, max: nameMax }),
      tier: oneOf(o.tier, `${f}.tier`, rules.foe.tiers, rules.foe.defaultTier),
      attributes: parseAttributes(o.attributes, `${f}.attributes`, rules),
    }
    for (const def of rules.foe.fields) enemy[def.id] = parseFoeField(o[def.id], `${f}.${def.id}`, def)
    return enemy
  })
  ids('enemies', out)
  return out
}

/** A step of the GameSet's ladder, or '' in a game that has none. */
const parseAttitude = (v: unknown, field: string, { attitudes }: AdventureRules) =>
  (attitudes ? oneOf(v, field, attitudes.options.map(o => o.id), attitudes.default) : '')

function parseCounters(v: unknown, rules: AdventureRules): AdventureCounter[] {
  const rests = (rules.rests ?? []).map(r => r.id)
  const out = list(v, 'counters', limits.maxCounters).map((x, i): AdventureCounter => {
    const f = `counters[${i}]`
    const o = obj(x, f)
    const max = int(o.max, `${f}.max`, 1, limits.counterMax)
    const moves = o.rests === undefined ? {} : obj(o.rests, `${f}.rests`)
    for (const id of Object.keys(moves)) if (!rests.includes(id)) fail(`${f}.rests: there is no rest "${id}"`)
    return {
      id: parseId(o.id, `${f}.id`),
      label: text(o.label, `${f}.label`, { min: 1, max: nameMax }),
      max,
      rests: Object.fromEntries(rests.filter(id => moves[id] !== undefined).map(id => [id, int(moves[id], `${f}.rests.${id}`, 0, max)])),
      ...(o.sceneEnd === undefined ? {} : { sceneEnd: int(o.sceneEnd, `${f}.sceneEnd`, 0, max) }),
      notes: list(o.notes, `${f}.notes`, limits.counterMax).map((n, k) => {
        const note = obj(n, `${f}.notes[${k}]`)
        return { at: int(note.at, `${f}.notes[${k}].at`, 1, max), text: text(note.text, `${f}.notes[${k}].text`, { min: 1, max: limits.textMax }) }
      }),
    }
  })
  ids('counters', out)
  return out
}

/** A condition's or a value's name in a GameSet, which may be camelCase. */
const GAME_NAME = /^[A-Za-z][A-Za-z0-9-]{0,59}$/
const gameName = (v: unknown, field: string) => (typeof v === 'string' && GAME_NAME.test(v) ? v : fail(`${field} must be a name`)) as string
const isSet = (v: unknown, field: string) => (v === undefined ? false : v === true || fail(`${field} must be true`)) as boolean

function promptValues(v: unknown, field: string): Record<string, PromptValue> {
  const entries = Object.entries(obj(v, field))
  if (!entries.length || entries.length > 5) fail(`${field} must name 1 to 5 values`)
  return Object.fromEntries(entries.map(([k, x]) => [
    gameName(k, field),
    (typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)) || (typeof x === 'string' && x.length <= 60) ? x : fail(`${field}.${k} must be a number, a word, true or false`)) as PromptValue,
  ]))
}

function promptWhen(v: unknown, field: string): PromptWhen {
  const o = obj(v, field)
  const counter = o.counter === undefined ? null : obj(o.counter, `${field}.counter`)
  const foe = o.foe === undefined ? null : obj(o.foe, `${field}.foe`)
  const when: PromptWhen = {
    ...(o.scene === undefined ? {} : { scene: parseId(o.scene, `${field}.scene`) }),
    ...(counter ? { counter: { id: parseId(counter.id, `${field}.counter.id`), from: int(counter.from, `${field}.counter.from`, 0, limits.counterMax) } } : {}),
    ...(o.round === undefined ? {} : { round: int(o.round, `${field}.round`, 1, 100) }),
    ...(isSet(o.everyRound, `${field}.everyRound`) ? { everyRound: true as const } : {}),
    ...(foe ? {
      foe: {
        id: parseId(foe.id, `${field}.foe.id`),
        ...(isSet(foe.turn, `${field}.foe.turn`) ? { turn: true as const } : {}),
        ...(foe.has === undefined ? {} : { has: gameName(foe.has, `${field}.foe.has`) }),
        ...(foe.lacks === undefined ? {} : { lacks: gameName(foe.lacks, `${field}.foe.lacks`) }),
        ...(foe.is === undefined ? {} : { is: promptValues(foe.is, `${field}.foe.is`) }),
      },
    } : {}),
    ...(o.character === undefined ? {} : { character: { has: gameName(obj(o.character, `${field}.character`).has, `${field}.character.has`) } }),
    ...(o.game === undefined ? {} : { game: promptValues(o.game, `${field}.game`) }),
  }
  if (!Object.keys(when).length) fail(`${field} must say when it shows`)
  return when
}

function parsePrompts(v: unknown): AdventurePrompt[] {
  const out = list(v, 'prompts', limits.maxPrompts).map((x, i): AdventurePrompt => {
    const f = `prompts[${i}]`
    const o = obj(x, f)
    const when = promptWhen(o.when, `${f}.when`)
    // Shown to the wrong people, a prompt gives a secret away, so a word that isn't known is refused, never guessed at.
    if (o.to !== undefined && o.to !== 'everyone' && o.to !== 'character') fail(`${f}.to must be everyone or character`)
    if ((o.to === 'character' || o.mark !== undefined) && !when.character) fail(`${f}.when.character says which characters it is about`)
    return {
      id: parseId(o.id, `${f}.id`),
      title: text(o.title, `${f}.title`, { min: 1, max: limits.titleMax }),
      text: text(o.text, `${f}.text`, { min: 1, max: limits.textMax }),
      ...(o.to === undefined ? {} : { to: o.to as 'everyone' | 'character' }),
      ...(o.mark === undefined ? {} : { mark: text(o.mark, `${f}.mark`, { min: 1, max: limits.markMax }) }),
      when,
    }
  })
  ids('prompts', out)
  return out
}

function parseNpcs(v: unknown, rules: AdventureRules): Npc[] {
  const out = list(v, 'npcs', limits.maxNpcs).map((n, i): Npc => {
    const f = `npcs[${i}]`
    const o = obj(n, f)
    return {
      id: parseId(o.id, `${f}.id`),
      name: text(o.name, `${f}.name`, { min: 1, max: nameMax }),
      role: text(o.role, `${f}.role`, { max: lineMax }),
      attitude: parseAttitude(o.attitude, `${f}.attitude`, rules),
      attributes: parseAttributes(o.attributes, `${f}.attributes`, rules),
      description: text(o.description, `${f}.description`, { max: limits.textMax }),
      secret: text(o.secret, `${f}.secret`, { max: limits.textMax }),
    }
  })
  ids('npcs', out)
  return out
}

function sceneEnemies(v: unknown, field: string, known: Set<string>): SceneEnemy[] {
  const seen = new Set<string>()
  return list(v, field, limits.maxSceneEnemies).map((x, i) => {
    const o = obj(x, `${field}[${i}]`)
    const id = text(o.id, `${field}[${i}].id`, { min: 1, max: 40 })
    if (!known.has(id)) fail(`${field}[${i}].id "${id}" is not one of the adventure's enemies`)
    if (seen.has(id)) fail(`${field}[${i}].id "${id}" is listed twice in one scene`)
    seen.add(id)
    return { id, count: int(o.count, `${field}[${i}].count`, 1, limits.maxCount, 1) }
  })
}

function sceneNpcs(v: unknown, field: string, known: Set<string>): string[] {
  const out = list(v, field, limits.maxSceneNpcs).map((x, i) => {
    const id = text(x, `${field}[${i}]`, { min: 1, max: 40 })
    if (!known.has(id)) fail(`${field}[${i}] "${id}" is not one of the adventure's NPCs`)
    return id
  })
  if (new Set(out).size !== out.length) fail(`${field} lists an NPC twice`)
  return out
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
/** The skills a check may name in a GameSet: '' is an Attribute-only Test, when the GameSet has them. */
export const checkSkills = (rules: AdventureRules) => [...(rules.checks.attributeOnly ? [''] : []), ...rules.checks.skillLists.flat()]

function sceneChecks(v: unknown, field: string, rules: AdventureRules): SceneCheck[] {
  const DCS = rules.checks.difficulties.map(d => d.dc)
  const skills = checkSkills(rules)
  const out = list(v, field, limits.maxSceneChecks).map((x, i): SceneCheck => {
    const f = `${field}[${i}]`
    const o = obj(x, f)
    const dc = int(o.dc, `${f}.dc`, Math.min(...DCS), Math.max(...DCS))
    if (!DCS.includes(dc)) fail(`${f}.dc must be one of ${DCS.join(', ')}`)
    return {
      id: parseId(o.id, `${f}.id`),
      label: text(o.label, `${f}.label`, { min: 1, max: limits.checkLabelMax }),
      attribute: oneOf(o.attribute, `${f}.attribute`, rules.attributes, rules.attributes[0]),
      skill: oneOf(o.skill, `${f}.skill`, skills, skills[0]),
      dc,
      kind: oneOf(o.kind, `${f}.kind`, adventureData.checkKinds, 'single') as SceneCheck['kind'],
    }
  })
  ids(field, out)
  return out
}

function sceneRewards(v: unknown, field: string): SceneReward[] {
  const out = list(v, field, limits.maxSceneRewards).map((x, i): SceneReward => {
    const f = `${field}[${i}]`
    const o = obj(x, f)
    return {
      id: parseId(o.id, `${f}.id`),
      kind: oneOf(o.kind, `${f}.kind`, adventureData.rewardKinds, 'treasure') as SceneReward['kind'],
      text: text(o.text, `${f}.text`, { min: 1, max: lineMax }),
    }
  })
  ids(field, out)
  return out
}

/** The name of an image being uploaded, from a request body. */
export const parseImageName = (body: unknown) => text((body as { name?: unknown } | null)?.name, 'name', { min: 1, max: limits.nameMax })

/** Only the shape is checked here; that the adventure has the image is checked on save (`checkStageImages`). */
const imageId = (v: unknown, field: string) => parseId(v, field)

function sceneStage(v: unknown, field: string): StageItem {
  if (v === undefined || v === null) return { kind: 'none' }
  const o = obj(v, field)
  const kind = oneOf(o.kind, `${field}.kind`, adventureData.stageKinds, 'none')
  if (kind === 'map') {
    const m = obj(o.map, `${field}.map`)
    const source = oneOf(m.source, `${field}.map.source`, adventureData.mapSources, 'own') as MapRef['source']
    const id = text(m.id, `${field}.map.id`, { min: 1, max: 40 }).toLowerCase()
    if (source === 'own' && !UUID.test(id)) fail(`${field}.map.id must be a UUID`)
    if (source === 'builtin' && !isBuiltInMapId(id)) fail(`${field}.map.id must be a built-in map's id`)
    return { kind: 'map', map: { source, id } }
  }
  if (kind === 'image') return { kind: 'image', imageId: imageId(o.imageId, `${field}.imageId`) }
  if (kind === 'slides') {
    const imageIds = list(o.imageIds, `${field}.imageIds`, limits.maxSlides).map((x, i) => imageId(x, `${field}.imageIds[${i}]`))
    if (!imageIds.length) fail(`${field}.imageIds needs at least one image`)
    return { kind: 'slides', imageIds }
  }
  return { kind: 'none' }
}

export function parseAdventure(body: unknown): AdventureDraft {
  const b = obj(body, 'body')
  const gameSet = text(b.gameSet ?? DEFAULT_ADVENTURE_GAMESET, 'gameSet', { min: 1, max: 40 })
  const rules = adventureRulesOf(gameSet)
  if (!rules) fail(`gameSet "${gameSet}" is not a game you can write adventures for`)
  const { min, max } = rules.levels
  const levelMin = int(b.levelMin, 'levelMin', min, max, min)
  const levelMax = int(b.levelMax, 'levelMax', min, max, max)
  if (levelMin > levelMax) fail('levelMin cannot be higher than levelMax')

  const visibility = oneOf(b.visibility, 'visibility', adventureData.visibilities, 'private')
  if (!adventureData.liveVisibilities.includes(visibility)) fail(`visibility "${visibility}" is not available yet`)

  // A save from a tab that still runs the old app may carry the old foe names (VTTER-200).
  const enemies = migrateAdventure({ gameSet, enemies: parseEnemies(b.enemies, rules) }).enemies
  const npcs = parseNpcs(b.npcs, rules)
  const counters = parseCounters(b.counters, rules)
  const prompts = parsePrompts(b.prompts)
  const enemyIds = new Set(enemies.map(e => e.id))
  const npcIds = new Set(npcs.map(n => n.id))

  const seen = new Set<string>()
  const scenes = list(b.scenes, 'scenes', limits.maxScenes).map((s, i): Scene => {
    // A save from a tab that still runs the old app sends one `text` field: it becomes GM notes (VTTER-222).
    const o = migrateScene(obj(s, `scenes[${i}]`))
    const id = text(o.id, `scenes[${i}].id`, { min: 1, max: 40 })
    if (!SCENE_ID.test(id)) fail(`scenes[${i}].id must be lowercase letters, digits and dashes`)
    if (seen.has(id)) fail(`scenes[${i}].id "${id}" is used twice`)
    seen.add(id)
    return {
      id,
      title: text(o.title, `scenes[${i}].title`, { min: 1, max: limits.titleMax }),
      type: oneOf(o.type, `scenes[${i}].type`, adventureData.sceneTypes, adventureData.sceneTypes[0]),
      readAloud: text(o.readAloud, `scenes[${i}].readAloud`, { max: limits.readAloudMax }),
      gmNotes: text(o.gmNotes, `scenes[${i}].gmNotes`, { max: limits.gmNotesMax }),
      checks: sceneChecks(o.checks, `scenes[${i}].checks`, rules),
      rewards: sceneRewards(o.rewards, `scenes[${i}].rewards`),
      enemies: sceneEnemies(o.enemies, `scenes[${i}].enemies`, enemyIds),
      npcs: sceneNpcs(o.npcs, `scenes[${i}].npcs`, npcIds),
      stage: sceneStage(o.stage, `scenes[${i}].stage`),
    }
  })

  return {
    gameSet,
    title: text(b.title, 'title', { min: 1, max: limits.titleMax }),
    summary: text(b.summary, 'summary', { max: limits.summaryMax }),
    levelMin,
    levelMax,
    visibility,
    scenes,
    enemies,
    npcs,
    ...(counters.length ? { counters } : {}),
    ...(prompts.length ? { prompts } : {}),
    hooks: list(b.hooks, 'hooks', limits.maxHooks).map((h, i) => text(h, `hooks[${i}]`, { min: 1, max: limits.textMax })),
  }
}
