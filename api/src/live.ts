// A Game's live state (VTTER-87, docs/adr/0017-live-shared-table.md; decision 2026-12-06 hero live state).
// Pure: the store does the I/O and the handler decides who may change what. Numbers come from /data.
//
// The state belongs to the Game, never to a hero record: each hero brought to the table has its own entry, keyed by the
// hero's id, that starts from the sheet at its maximums. Every change is numbered (`rev`), and a change sent from an
// older number is refused, so two people at the table can never overwrite each other unseen (ADR 0014, point 10).
import character from '../../data/character.json'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
import gameData from '../../data/game.json'
import { leftPlayCauses } from './left-play.ts'
import { fail, int, list, obj, oneOf, type CharacterSheet } from './sheet.ts'

export const CHIPS = core.chips
export const LIVE = gameData.live
export const CHIP_COLOURS = CHIPS.colours.map(c => c.id) as ChipColour[]
export type ChipColour = 'white' | 'red' | 'blue'

/** Chips a hero holds, by colour. Mythic chips are counted apart: they sit outside the cap (§6.7). */
export type Chips = Record<ChipColour, number> & { mythic: number }

/** One hero's live state in one Game. Everything else on the hero is read from the live sheet. */
export interface HeroLive {
  grit: number
  ember: number
  /** One entry per Wound, the Attribute rolled on the d6 ('' until rolled), as on the sheet. */
  wounds: string[]
  deathFails: number
  down: boolean
  stable: boolean
  supplyDie: string
  chips: Chips
  /** The conditions on the hero (core rules §6.9), by id from `data/core.json` (VTTER-229). */
  conditions: string[]
  /** Whether the hero has spent their Oath this adventure. */
  oathSpent: boolean
  /** Oathbreaks held (§8.3), 0 to `core.oathbreaks.max`. */
  oathbreaks: number
  /** The hero left play this adventure (died or lost to chaos): one of the GameSet's causes, written back at the end. */
  leftPlay: string | null
  /**
   * Internal, never sent and never set by a request: who brought the hero (a Cognito id, storage only), so a hero
   * swapped out mid-adventure can still be written back, and the sheet's Wounds and Supply die when it came in, so the
   * write-back writes changes, not copies (decision 2026-12-06, point 7). Absent on entries stored before VTTER-229.
   */
  memberId?: string
  start?: { wounds: string[]; supplyDie: string }
}

/** Who made the latest change and what it was, for the table log to pick up (VTTER-88). Player IDs only. */
export interface LiveChange { playerId: string; what: string; at: string }

/**
 * What the stage shows (VTTER-222): the scene the GM moved to, and the map on the stage, a bare UUID of one of the GM's
 * own maps. Moving to a scene puts that scene's stage map up; the GM can put another of their maps, or none, off-script.
 * Only the GM sees the scene id, since a scene's id can give the story away.
 */
export interface Stage {
  sceneId: string | null
  mapId: string | null
  /** The change number that last set the stage, so a page reads the map again only when the stage itself changes. */
  rev: number
}
export const emptyStage = (): Stage => ({ sceneId: null, mapId: null, rev: 0 })

export interface LiveState {
  rev: number
  /**
   * Names this run of the adventure (VTTER-229), so the write-back at its end is keyed `<gameId>#<runId>` and a
   * repeated one changes nothing. Ending the adventure starts a new run. '' on items stored before it, until the next change.
   */
  runId: string
  dread: number
  stage: Stage
  /** By hero id. Includes heroes no longer at the table: a swapped-out hero keeps its state (decision 2026-12-06, point 6). */
  heroes: Record<string, HeroLive>
  lastChange: LiveChange | null
  updatedAt: string
}

/** The limits a hero's live values are held to, all derived from the sheet and /data. */
export interface Maxima { grit: number | null; ember: number | null; woundSlots: number; chipCap: number }

interface CallingNumbers { grit: { base: number; perLevel: number }; ember: { base: number; attribute: string } }

const attr = (sheet: Pick<CharacterSheet, 'attributes'>, name: string) =>
  sheet.attributes[name.toLowerCase() as keyof CharacterSheet['attributes']] ?? 0

/** The same formulas as the app's `derive()` (app/src/engine/sheet.ts), from the same /data. A test pins the two together. */
export function maximaOf(sheet: Pick<CharacterSheet, 'calling' | 'ancestry' | 'level' | 'attributes'>): Maxima {
  const calling = (creation.callings as Record<string, CallingNumbers>)[sheet.calling]
  const ancestry = (creation.ancestries as Record<string, { extraWoundSlots?: number }>)[sheet.ancestry]
  return {
    grit: calling ? calling.grit.base + attr(sheet, 'Might') + sheet.level * calling.grit.perLevel : null,
    ember: calling ? calling.ember.base + attr(sheet, calling.ember.attribute) : null,
    woundSlots: character.woundSlots.base + (ancestry?.extraWoundSlots ?? 0),
    chipCap: CHIPS.capBase + sheet.level * CHIPS.capPerLevel,
  }
}

export const noChips = (): Chips => ({ white: 0, red: 0, blue: 0, mythic: 0 })
export const chipCount = (c: Chips) => CHIP_COLOURS.reduce((n, colour) => n + c[colour], 0)
export const chipWorth = (c: Chips) => CHIPS.colours.reduce((n, { id, worth }) => n + c[id as ChipColour] * worth, 0)

/**
 * A hero entering the Game: Grit and Ember at their maximums, the sheet's Wounds and Supply die, no chips, no
 * conditions, the Oath unspent. `start` remembers the sheet's Wounds and Supply die for the write-back.
 */
export function startingState(sheet: CharacterSheet, memberId: string): HeroLive {
  const max = maximaOf(sheet)
  return {
    grit: max.grit ?? sheet.grit,
    ember: max.ember ?? sheet.ember,
    wounds: [...sheet.wounds],
    deathFails: 0,
    down: false,
    stable: false,
    supplyDie: sheet.supplyDie,
    chips: noChips(),
    conditions: [],
    oathSpent: false,
    oathbreaks: 0,
    leftPlay: null,
    memberId,
    start: { wounds: [...sheet.wounds], supplyDie: sheet.supplyDie },
  }
}

/**
 * An entry as stored, with the fields added since VTTER-87 filled in: an entry written before them reads as no
 * conditions, the Oath unspent and in play. One with no `start` takes its own values, so it writes back no change
 * it can't prove. `memberId` is filled in only when the hero's member is known (at the table now).
 */
export function normalizeHero(h: HeroLive, memberId?: string): HeroLive {
  return {
    ...h,
    conditions: h.conditions ?? [],
    oathSpent: h.oathSpent ?? false,
    oathbreaks: h.oathbreaks ?? 0,
    leftPlay: h.leftPlay ?? null,
    memberId: h.memberId ?? memberId,
    start: h.start ?? { wounds: [...h.wounds], supplyDie: h.supplyDie },
  }
}

/** The owner raised a level or swapped gear mid-Game: a new maximum applies at once, and values above it drop to it. */
export function clampToSheet(h: HeroLive, max: Maxima): HeroLive {
  return {
    ...h,
    grit: max.grit === null ? h.grit : Math.min(h.grit, max.grit),
    ember: max.ember === null ? h.ember : Math.min(h.ember, max.ember),
    wounds: h.wounds.slice(0, max.woundSlots),
  }
}

/** Dread at the start: the number of players (§6.8). In a solo Game the GM is the one player. */
export function startingDread(memberCount: number, solo: boolean) {
  return core.dread.startPerPlayer * (solo ? 1 : Math.max(memberCount - 1, 0))
}

export function emptyState(memberCount: number, solo: boolean): LiveState {
  return { rev: 0, runId: '', dread: startingDread(memberCount, solo), stage: emptyStage(), heroes: {}, lastChange: null, updatedAt: '' }
}

/** What a request may ask for. It names a value to set, so only the owner or the GM may send one (decision 2026-12-06, point 3). */
export type LiveChangeRequest =
  | { rev: number; kind: 'dread'; dread: number }
  | { rev: number; kind: 'hero'; heroId: string; set: Partial<HeroLive> }
  /** `mapId` undefined means the scene's own stage map; null clears the stage; a UUID is the GM's choice off-script. */
  | { rev: number; kind: 'stage'; sceneId: string | null; mapId?: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SCENE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const HERO_FIELDS = [
  'grit', 'ember', 'wounds', 'deathFails', 'down', 'stable', 'supplyDie', 'chips', 'conditions', 'oathSpent', 'oathbreaks', 'leftPlay',
] as const
export const CONDITIONS: string[] = core.conditions
const bool = (v: unknown, field: string) => (typeof v === 'boolean' ? v : fail(`${field} must be true or false`))

/**
 * Reads a change request. The shape is checked here; whether the values fit this hero (its maximums, the chip cap,
 * the Mythic chips left at the table) is checked by `applyHeroSet`, which knows the sheet. Anything else in the
 * body (an owner id, a `sub`, a GM flag) is ignored: the caller comes only from the token.
 */
export function parseLiveChange(body: unknown): LiveChangeRequest {
  const b = obj(body, 'body')
  const rev = int(b.rev, 'rev', 0, Number.MAX_SAFE_INTEGER)
  const sent = (['dread', 'hero', 'stage'] as const).filter(k => b[k] !== undefined)
  if (sent.length !== 1) fail('Send one of dread, hero or stage')
  if (sent[0] === 'dread') return { rev, kind: 'dread', dread: int(b.dread, 'dread', 0, LIVE.dreadMax) }
  if (sent[0] === 'stage') {
    const st = obj(b.stage, 'stage')
    let sceneId: string | null = null
    if (st.sceneId !== null && st.sceneId !== undefined) {
      if (typeof st.sceneId !== 'string' || !SCENE_ID.test(st.sceneId)) fail('stage.sceneId must be a scene id')
      sceneId = st.sceneId
    }
    if (st.mapId === undefined) {
      if (sceneId === null) fail('Name a scene or a map for the stage')
      return { rev, kind: 'stage', sceneId }
    }
    if (st.mapId !== null && (typeof st.mapId !== 'string' || !UUID.test(st.mapId))) fail('stage.mapId must be a UUID')
    return { rev, kind: 'stage', sceneId, mapId: st.mapId === null ? null : (st.mapId as string).toLowerCase() }
  }

  const hero = obj(b.hero, 'hero')
  if (typeof hero.id !== 'string' || !UUID.test(hero.id)) fail('hero.id must be a UUID')
  const raw = obj(hero.set, 'hero.set')
  const unknown = Object.keys(raw).filter(k => !(HERO_FIELDS as readonly string[]).includes(k))
  if (unknown.length) fail(`hero.set can't change ${unknown.join(', ')}`)
  if (!Object.keys(raw).length) fail('hero.set is empty')

  const set: Partial<HeroLive> = {}
  if (raw.grit !== undefined) set.grit = int(raw.grit, 'grit', 0, LIVE.valueMax)
  if (raw.ember !== undefined) set.ember = int(raw.ember, 'ember', 0, LIVE.valueMax)
  if (raw.deathFails !== undefined) set.deathFails = int(raw.deathFails, 'deathFails', 0, character.deathRollFailures)
  if (raw.down !== undefined) set.down = bool(raw.down, 'down')
  if (raw.stable !== undefined) set.stable = bool(raw.stable, 'stable')
  if (raw.supplyDie !== undefined) set.supplyDie = oneOf(raw.supplyDie, 'supplyDie', character.supplyDice, '')
  if (raw.wounds !== undefined) {
    set.wounds = list(raw.wounds, 'wounds', character.woundSlots.max)
      .map((w, i) => oneOf(w, `wounds[${i}]`, [...core.attributes, ''], ''))
  }
  if (raw.conditions !== undefined) {
    const conditions = list(raw.conditions, 'conditions', CONDITIONS.length).map((c, i) => oneOf(c, `conditions[${i}]`, CONDITIONS, ''))
    if (conditions.some(c => c === '')) fail('conditions can\'t hold a blank')
    if (new Set(conditions).size !== conditions.length) fail('conditions lists a condition twice')
    set.conditions = conditions
  }
  if (raw.oathSpent !== undefined) set.oathSpent = bool(raw.oathSpent, 'oathSpent')
  if (raw.oathbreaks !== undefined) set.oathbreaks = int(raw.oathbreaks, 'oathbreaks', 0, core.oathbreaks.max)
  if (raw.leftPlay !== undefined) {
    if (raw.leftPlay === null) set.leftPlay = null
    else {
      const causes = leftPlayCauses()
      if (typeof raw.leftPlay !== 'string' || !causes.includes(raw.leftPlay)) fail(`leftPlay must be one of: ${causes.join(', ')}`)
      set.leftPlay = raw.leftPlay
    }
  }
  if (raw.chips !== undefined) {
    const c = obj(raw.chips, 'chips')
    const extra = Object.keys(c).filter(k => k !== 'mythic' && !(CHIP_COLOURS as string[]).includes(k))
    if (extra.length) fail(`chips has no colour ${extra.join(', ')}`)
    const chips = noChips()
    for (const colour of CHIP_COLOURS) chips[colour] = int(c[colour], `chips.${colour}`, 0, LIVE.valueMax, 0)
    chips.mythic = int(c.mythic, 'chips.mythic', 0, CHIPS.mythicTotal, 0)
    set.chips = chips
  }
  return { rev, kind: 'hero', heroId: hero.id.toLowerCase(), set }
}

/**
 * The hero's new state after a direct change, or a ValidationError if it breaks a limit: Grit and Ember above their
 * maximums, more Wounds than slots, more chips than the cap, or more Mythic chips than exist at the table.
 * `mythicElsewhere` counts the Mythic chips the other heroes in this Game hold.
 */
export function applyHeroSet(current: HeroLive, set: Partial<HeroLive>, max: Maxima, mythicElsewhere: number): HeroLive {
  const next: HeroLive = {
    ...current, ...set,
    chips: set.chips ?? current.chips, wounds: set.wounds ?? current.wounds, conditions: set.conditions ?? current.conditions,
  }
  if (max.grit !== null && next.grit > max.grit) fail(`Grit can't be more than ${max.grit}`)
  if (max.ember !== null && next.ember > max.ember) fail(`Ember can't be more than ${max.ember}`)
  if (next.wounds.length > max.woundSlots) fail(`This hero has ${max.woundSlots} Wound slots`)
  if (set.chips) {
    if (chipCount(next.chips) > max.chipCap) fail(`The chip cap is ${max.chipCap}`)
    if (next.chips.mythic + mythicElsewhere > CHIPS.mythicTotal) fail(`Only ${CHIPS.mythicTotal} Mythic chips exist`)
  }
  return next
}

/** A short line for the table log: what changed, never a Cognito id. */
export function describeChange(change: LiveChangeRequest, heroName?: string): string {
  if (change.kind === 'dread') return `Dread set to ${change.dread}`
  // Never the scene's title or id: every member reads this line.
  if (change.kind === 'stage') return 'The stage changed'
  return `${heroName ?? 'A hero'}: ${Object.keys(change.set).join(', ')} changed`
}

/**
 * What a socket is told: only that something changed, never what. `changed` carries the new change number, so a page
 * that already has it fetches nothing; `roster` means the Game itself changed (a member or a hero), so reload it.
 */
export type LiveNudge = { type: 'changed'; rev: number } | { type: 'roster' }

