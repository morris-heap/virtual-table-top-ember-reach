// A fight at a Game's live table (VTTER-36, ADR 0020). The table engine runs here, on the API, from the Game's GameSet:
// its newest version's rules and `combat` section, from data/gamesets/fights.json. The fight is stored on the live item
// and every change to it is numbered like any other. Dice are rolled here, never sent. Each member's view is built by
// `fightView`, field by field, for what they may see. Nothing here names any one game.
import fights from '../../data/gamesets/fights.json'
import {
  applyFight, type Arrivals, buildFight, drawsByChoice, enterFight, type Fight, type FightAlly, type FightCharacter, FightError, type FightField, type FightFoe, fightLive, fightNews,
  type FightRequest, type FightRules, fightTakesLive, fightView, type FightView, type LiveShapes, loadFightRules, mayMove, mayUnlock, moveByGm, movedBy, moveFighter, openTargets, passesFoes, raisedBy,
  removeFoes, requestText, runOn, strideOf, throwerOf, unlockFighter, type Viewer,
} from '../../app/src/engine/gameset/fight.ts'
import { RuleError } from '../../app/src/engine/gameset/run.ts'
import { hexCount, type Grid } from '../../app/src/engine/hex.ts'
import { enemyFromLibrary, libraryOf } from '../../app/src/engine/library.ts'
import type { Enemy, Scene } from './adventure.ts'
import { type CastFighter, joinTokens, tokensFor } from './fight-tokens.ts'
import { gameSettingsOf, showsTargets } from './game-settings.ts'
import { liveDefinition, type LiveValue } from './live-props.ts'
import { outMark, type Piece, pieceRulesOf, settled, withFlag } from './live-pieces.ts'
import type { PieceRules } from '../../app/src/engine/pieceRules.ts'
import { carriedTo, obstacles, type PieceMap } from '../../app/src/engine/pieces.ts'
import { maximaOf, type CharacterLive, type LiveState } from './live.ts'
import { fail, obj, type CharacterSheet } from './sheet.ts'
import type { Ally } from './story.ts'
import type { RollCard } from './table-log.ts'
import { raise } from './walls.ts'
import { addCounts, bagLeft, emptyPot, potHolds, tokensDefinition, type Counts, type Once, type Pot } from './tokens.ts'

export { FightError, RuleError, throwerOf }
export type { Fight }

const FILES = (fights as { gameSets: Record<string, { combat: unknown; version: unknown }> }).gameSets
const RULES = new Map<string, FightRules>()

/** A GameSet's fight rules, loaded once, or undefined for a GameSet that has no fights. */
export function fightRulesOf(gameSet: string): FightRules | undefined {
  const file = FILES[gameSet]
  if (!file) return undefined
  let rules = RULES.get(gameSet)
  if (!rules) RULES.set(gameSet, (rules = loadFightRules(file)))
  return rules
}

// --- Reading a request ---

/** What a fight change asks: start one, end it, or one of the engine's requests. */
export type FightBody =
  /**
   * `tokens` are the foes standing on the stage map, each by its token (VTTER-306), and `foes` those besides. `show` also shows
   * the players those tokens (VTTER-352).
   */
  | { do: 'start'; foes: { id: string; count: number }[]; tokens?: string[]; show?: true; setup: Record<string, string> }
  | { do: 'end' }
  /**
   * Fighters join the one under way (VTTER-353): foes on the stage map, each by its token (VTTER-305), `foes` besides those, and `who`
   * by id: characters at the table and their allies. `place` puts `foes` on the map round a hex first. `show` also shows the
   * players the tokens of all that join.
   */
  | { do: 'enter'; tokens: string[]; foes: { id: string; count: number }[]; who: string[]; place?: { type: string; at: number }; show?: true }
  /** A foe leaves the fight and its token stays on the map (VTTER-353). */
  | { do: 'leave'; entity: string }
  | FightRequest

const KEY = /^[A-Za-z0-9][A-Za-z0-9:|_.-]{0,119}$/
const NAME = /^[a-z0-9][a-z0-9-]{0,59}$/
/** A game property's name, which may be camelCase. */
const PROP = /^[A-Za-z][A-Za-z0-9-]{0,59}$/
const MAX_TARGETS = 20
/** Past any map's last hex. Whether the map up has it is checked against that map. */
const MAX_HEX = 1_000_000
/** The most rolls the GM shows the table at once: as many as a view holds. */
const MAX_SHARED = 40
const MAX_FOES = 20
const MAX_COUNT = 20
/** The most foes one fight may hold, so the live item stays well inside DynamoDB's item size. */
const MAX_FOES_IN_ALL = 40
/** The most characters and allies who join at once: more than a table holds. */
const MAX_WHO = 40

const key = (v: unknown, field: string) => (typeof v === 'string' && KEY.test(v) ? v : fail(`fight.${field} must be an id`)) as string
const name = (v: unknown, field: string) => (typeof v === 'string' && NAME.test(v) ? v : fail(`fight.${field} must be a name`)) as string
const prop = (v: unknown, field: string) => (typeof v === 'string' && PROP.test(v) ? v : fail(`fight.${field} must be a property name`)) as string
const flag = (v: unknown, field: string) => (typeof v === 'boolean' ? v : fail(`fight.${field} must be true or false`)) as boolean
const whole = (v: unknown, field: string, min: number, max: number) =>
  (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? v : fail(`fight.${field} must be a whole number from ${min} to ${max}`)) as number

/** Reads a fight change field by field. Anything else in it is ignored: who asks comes only from the token. */
export function parseFightBody(raw: unknown): FightBody {
  const b = obj(raw, 'fight')
  const card = (v: unknown, field: string) => {
    const c = obj(v, `fight.${field}`)
    return { hand: key(c.hand, `${field}.hand`), card: key(c.card, `${field}.card`), member: key(c.member, `${field}.member`) }
  }
  // Only that they throw their dice themselves (VTTER-301): what the dice show is never read from a request.
  const byHand = b.byHand !== undefined && flag(b.byHand, 'byHand') ? { byHand: true as const } : {}
  const counted = (v: unknown) => {
    if (!Array.isArray(v) || v.length > MAX_FOES) fail(`fight.foes must list at most ${MAX_FOES} foes`)
    return (v as unknown[]).map((f, i) => {
      const o = obj(f, `fight.foes[${i}]`)
      return { id: name(o.id, `foes[${i}].id`), count: whole(o.count, `foes[${i}].count`, 1, MAX_COUNT) }
    })
  }
  const ids = (v: unknown, field: string, most: number) => {
    if (v === undefined) return []
    if (!Array.isArray(v) || v.length > most) fail(`fight.${field} must list at most ${most}`)
    return [...new Set((v as unknown[]).map((t, i) => key(t, `${field}[${i}]`)))]
  }
  switch (b.do) {
    case 'start': {
      const foes = counted(b.foes)
      const setup = b.setup === undefined ? {} : obj(b.setup, 'fight.setup')
      if (b.tokens !== undefined && (!Array.isArray(b.tokens) || b.tokens.length > MAX_FOES_IN_ALL)) fail(`fight.tokens must list at most ${MAX_FOES_IN_ALL} tokens`)
      const tokens = b.tokens === undefined ? undefined : [...new Set((b.tokens as unknown[]).map((t, i) => key(t, `tokens[${i}]`)))]
      if (foes.reduce((n, f) => n + f.count, tokens?.length ?? 0) > MAX_FOES_IN_ALL) fail(`A fight holds at most ${MAX_FOES_IN_ALL} foes`)
      return {
        do: 'start',
        foes,
        ...(tokens ? { tokens } : {}),
        ...(b.show !== undefined && flag(b.show, 'show') ? { show: true as const } : {}),
        setup: Object.fromEntries(Object.entries(setup).slice(0, 10).map(([k, v]) => [prop(k, 'setup'), prop(v, `setup.${k}`)])),
      }
    }
    case 'enter': {
      const tokens = ids(b.tokens, 'tokens', MAX_FOES_IN_ALL)
      const foes = b.foes === undefined ? [] : counted(b.foes)
      const who = ids(b.who, 'who', MAX_WHO)
      if (!tokens.length && !foes.length && !who.length) fail('fight.enter must name who joins')
      const place = b.place === undefined ? undefined : obj(b.place, 'fight.place')
      if (place && !foes.length) fail('fight.place needs foes to put on the map')
      return {
        do: 'enter', tokens, foes, who,
        ...(place ? { place: { type: name(place.type, 'place.type'), at: whole(place.at, 'place.at', 0, MAX_HEX) } } : {}),
        ...(b.show !== undefined && flag(b.show, 'show') ? { show: true as const } : {}),
      }
    }
    case 'leave': return { do: 'leave', entity: key(b.entity, 'entity') }
    case 'end': case 'endRound': case 'throw': case 'cancel': return { do: b.do }
    case 'roll': case 'endTurn': case 'finish': return { do: b.do, ...byHand }
    case 'agree': return { do: 'agree', yes: flag(b.yes, 'yes') }
    case 'skip': return { do: 'skip', property: prop(b.property, 'property'), ...byHand }
    case 'share': {
      if (!Array.isArray(b.rolls) || !b.rolls.length || b.rolls.length > MAX_SHARED) fail(`fight.rolls must list 1 to ${MAX_SHARED} rolls`)
      return { do: 'share', rolls: (b.rolls as unknown[]).map((n, i) => whole(n, `rolls[${i}]`, 0, Number.MAX_SAFE_INTEGER)) }
    }
    case 'draw': return { do: b.do, hand: key(b.hand, 'hand'), ...byHand }
    case 'extra': return { do: b.do, hand: key(b.hand, 'hand') }
    case 'play': return { do: 'play', hand: key(b.hand, 'hand'), card: key(b.card, 'card'), ...byHand }
    case 'hold': return { do: 'hold', hand: key(b.hand, 'hand'), card: key(b.card, 'card'), ...(b.replace === undefined ? {} : { replace: key(b.replace, 'replace') }) }
    case 'pass': return { do: 'pass', hand: key(b.hand, 'hand'), card: key(b.card, 'card'), to: key(b.to, 'to') }
    case 'joker': return { do: 'joker', hand: key(b.hand, 'hand'), target: key(b.target, 'target') }
    case 'combo': {
      if (!Array.isArray(b.cards) || b.cards.length !== 2) fail('fight.cards must be two cards')
      const [a, c] = b.cards as unknown[]
      return { do: 'combo', cards: [card(a, 'cards[0]'), card(c, 'cards[1]')], ...byHand }
    }
    case 'begin': return { do: b.do, entity: key(b.entity, 'entity'), ...byHand }
    case 'bonus': return { do: b.do, entity: key(b.entity, 'entity') }
    case 'act': {
      if (b.targets !== undefined && (!Array.isArray(b.targets) || b.targets.length > MAX_TARGETS)) fail(`fight.targets must list at most ${MAX_TARGETS}`)
      return {
        do: 'act', entity: key(b.entity, 'entity'), action: name(b.action, 'action'),
        ...(b.row === undefined ? {} : { row: name(b.row, 'row') }),
        ...(b.target === undefined ? {} : { target: key(b.target, 'target') }),
        ...(b.targets === undefined ? {} : { targets: (b.targets as unknown[]).map((t, i) => key(t, `targets[${i}]`)) }),
        ...(b.hex === undefined ? {} : { hex: whole(b.hex, 'hex', 0, MAX_HEX) }),
        ...(b.towards === undefined ? {} : { towards: whole(b.towards, 'towards', 0, MAX_HEX) }),
        ...(b.die === undefined ? {} : { die: whole(b.die, 'die', 0, 99) }),
        ...byHand,
      }
    }
    case 'answer': {
      const v = b.value
      if (Number.isInteger(v) && Math.abs(v as number) <= 10_000) return { do: 'answer', value: v as number }
      return { do: 'answer', value: name(v, 'value') }
    }
    case 'condition': return { do: 'condition', entity: key(b.entity, 'entity'), condition: name(b.condition, 'condition'), on: flag(b.on, 'on') }
    case 'correct': return { do: 'correct', entity: key(b.entity, 'entity'), property: prop(b.property, 'property'), value: whole(b.value, 'value', 0, 10_000) }
    case 'set': {
      const v = b.value
      const value = typeof v === 'boolean' ? v : Number.isInteger(v) && Math.abs(v as number) <= 10_000 ? v as number : prop(v, 'value')
      return { do: 'set', game: prop(b.game, 'game'), value }
    }
    default: return fail('fight.do is unknown') as never
  }
}

// --- Running a change ---

/** A character at the table, as the handler reads it. */
export interface FightSeat { characterId: string; memberId: string; sheet: CharacterSheet }

/** How the live table spells each live property: its option ids and the id of the tokens held apart. */
export function liveShapes(gameSet: string): LiveShapes {
  return Object.fromEntries(liveDefinition(gameSet).character.map(p => [p.id, {
    ...(p.options.length ? { options: p.options.map(o => o.id) } : {}),
    ...(p.apart ? { apart: p.apart.id } : {}),
  }]))
}

/** What the table holds as a fight starts: its values, what is left in the bag and what lies in the pot. */
function tableNow(state: LiveState, gameSet: string) {
  const tokens = tokensDefinition(gameSet)
  const pot = state.pot ?? emptyPot()
  const held = tokens ? Object.values(state.characters).map(c => c.values[tokens.prop.id] as Counts) : []
  // A pot of tokens is the table's own value; beside a number, it is what the characters lost into it.
  const holds = tokens ? potHolds(tokens.pot ? state.table[tokens.pot.id] as number | Counts : 0, pot) : []
  const apart = tokens?.prop.apart?.id
  return {
    live: state.table,
    bag: tokens ? bagLeft(tokens, [...held, ...holds]) : {},
    pot: holds.reduce((sum, l) => addCounts(sum, l), {} as Counts),
    apartHeld: apart ? held.reduce((n, h) => n + (h?.[apart] ?? 0), 0) : 0,
    apartPot: pot.apart,
    used: pot.used ?? [],
  }
}

/**
 * Who lost the tokens the pot gained (the pot keeps them by character, for looting): those whose tokens of that colour went
 * down in this change, most first. Tokens taken out of the pot come off whoever lost the most.
 */
export function settlePot(pot: Pot, enginePot: Counts, apartPot: number, before: Record<string, Counts>, after: Record<string, Counts>): Pot {
  const lost: Record<string, Counts> = structuredClone(pot.lost)
  for (const [colour, total] of Object.entries(enginePot)) {
    let gap = total - Object.values(lost).reduce((n, l) => n + (l[colour] ?? 0), 0)
    const ids = Object.keys(after)
    const dropped = ids.map(id => ({ id, by: (before[id]?.[colour] ?? 0) - (after[id]?.[colour] ?? 0) })).sort((a, b) => b.by - a.by)
    while (gap > 0 && ids.length) {
      const who = dropped.find(d => d.by > 0) ?? dropped[0]!
      lost[who.id] = { ...lost[who.id], [colour]: (lost[who.id]?.[colour] ?? 0) + 1 }
      who.by--
      gap--
    }
    while (gap < 0) {
      const most = Object.entries(lost).sort(([, a], [, b]) => (b[colour] ?? 0) - (a[colour] ?? 0))[0]
      if (!most || !(most[1][colour] ?? 0)) break
      lost[most[0]] = { ...most[1], [colour]: most[1][colour]! - 1 }
      gap++
    }
  }
  return { lost, apart: apartPot }
}

/** What an ally from the adventure is called in the fight (VTTER-232). */
export const allyId = (a: Ally) => `ally:${a.characterId}:${a.id}`

/** The story once a fight is over: an ally it took out of play is gone. */
function afterFight(state: LiveState): LiveState {
  const entities = state.fight?.state.entities ?? []
  const allies = state.story?.allies ?? []
  const left = allies.filter(a => !entities.some(e => e.id === allyId(a) && !e.inPlay))
  return left.length === allies.length ? state : { ...state, story: { ...state.story, allies: left } }
}

/** The number the fight's next line in its log has. */
const lineAfter = (f: Fight) => f.logStart + f.state.log.length

/** How the last fight ended (VTTER-360), kept until the next one or another scene: the fight itself is gone, and its last dice still land. */
export interface FightEnd {
  /** The change number it ended with. */
  n: number
  text: string
  /** The number of its last line, which tells its dice from another fight's. */
  last: number
  /** What was rolled in that change, as the GM and as the players may see it: no one else's words are in it. */
  gm: Pick<FightView, 'rolls' | 'cards'>
  players: Pick<FightView, 'rolls' | 'cards'>
}

/** The table with the fight gone. `from` is the first line of its log that nobody has been sent, and `text` how it ended unless a Side won. */
function withoutFight(rules: FightRules, fight: Fight, state: LiveState, gameSet: string, from: number, text: string): LiveState {
  const { fight: _over, ...rest } = afterFight(mirror(rules, fight, state, gameSet))
  const seen = (gm: boolean) => {
    const view = fightView(rules, fight, { id: '', gm }, undefined, {})
    // Nothing can be shown to the table once the fight is gone, so nothing offers it.
    return { rolls: view.rolls.filter(r => r.n >= from).map(({ secret: _secret, ...r }) => r), cards: (view.cards ?? []).filter(c => c.rolls.some(n => n >= from)), over: view.over }
  }
  const { over, ...players } = seen(false)
  const { over: _same, ...gm } = seen(true)
  return { ...rest, ended: { n: state.rev + 1, text: over?.text ?? text, last: lineAfter(fight) - 1, gm, players } }
}

/** How the last fight ended, for this member. Null when a fight is on, or none has ended here. */
export function fightEndView(gameSet: string, state: LiveState, gm: boolean) {
  const end = state.fight ? undefined : state.ended
  const rules = fightRulesOf(gameSet)
  if (!end || !rules) return null
  const { rolls, cards } = gm ? end.gm : end.players
  const { dice } = rules.def.labels
  return { n: end.n, text: end.text, rolls, cards, log: [{ n: end.last }], labels: { ...(dice ? { dice } : {}) } }
}

/** Whether this GameSet lets each player have their hands drawn for them (VTTER-360). */
export const choosesDraw = (gameSet: string): boolean => {
  const rules = fightRulesOf(gameSet)
  return !!rules && drawsByChoice(rules)
}

/** The live table after the fight changed: each character's mirrored values, the table's, and the pot. */
function mirror(rules: FightRules, fight: Fight, state: LiveState, gameSet: string): LiveState {
  const out = fightLive(rules, fight, liveShapes(gameSet))
  const characters: Record<string, CharacterLive> = { ...state.characters }
  for (const [id, values] of Object.entries(out.characters)) {
    // A character whose member has left keeps its own values: it was written back as they left.
    if (!characters[id]) continue
    characters[id] = { ...characters[id], values: { ...characters[id].values, ...values } }
  }
  const tokens = tokensDefinition(gameSet)
  const pick = (s: Record<string, CharacterLive>) =>
    Object.fromEntries(Object.entries(s).map(([id, c]) => [id, (tokens ? c.values[tokens.prop.id] : {}) as Counts]))
  const potIn = tokens?.pot?.type === 'tokens' ? tokens.pot.id : undefined
  const before = state.pot ?? emptyPot()
  const settled = !tokens ? undefined : potIn !== undefined ? { ...before, apart: out.apartPot }
    : { ...settlePot(before, out.pot, out.apartPot, pick(state.characters), pick(characters)), ...(before.used ? { used: before.used } : {}) }
  // What the fight can use once an adventure stays used at the table.
  const used = [...new Set([...before.used ?? [], ...out.used as Once[]])]
  return {
    ...state,
    characters,
    table: { ...state.table, ...out.table, ...(potIn !== undefined ? { [potIn]: { ...state.table[potIn] as Counts, ...out.pot } } : {}) },
    ...(settled ? { pot: { ...settled, ...(used.length ? { used } : {}) } } : {}),
    fight,
  }
}

/** A live change made beside the fight (a value set by hand, a token action) is taken into it, so the two agree. */
export function fightFollowsTable(state: LiveState, gameSet: string, characterIds: string[]): LiveState {
  const rules = fightRulesOf(gameSet)
  if (!rules || !state.fight) return state
  const characters = Object.fromEntries(characterIds.filter(id => state.characters[id]).map(id => [id, state.characters[id].values]))
  return { ...state, fight: fightTakesLive(rules, state.fight, { characters, table: tableNow(state, gameSet) }, liveShapes(gameSet)) }
}

/** What a fight change adds to the table log: what any player may read, and what is for the GM's alone. */
interface FightNews { events: (string | RollCard)[]; gmEvents: RollCard[] }

/** The most cards one change logs. A bigger one, such as a blast that everyone dodges, still shows whole on the stage. */
const MAX_CARDS = 12

/** One entry for each roll, and one for each run of lines between them, within what the log holds. */
function newsOf(rules: FightRules, before: Fight | undefined, after: Fight, shared?: number[]): FightNews {
  const { lines, forGm } = fightNews(rules, before, after, shared)
  const events: (string | RollCard)[] = []
  let cards = 0
  for (const line of lines) {
    const last = events.at(-1)
    if (typeof line !== 'string') { if (cards++ < MAX_CARDS) events.push(line) }
    else if (typeof last === 'string') events[events.length - 1] = `${last} · ${line}`
    else events.push(line)
  }
  return { events: events.map(e => (typeof e === 'string' && e.length > 900 ? `${e.slice(0, 897)}...` : e)), gmEvents: forGm.slice(0, MAX_CARDS) }
}

/** A foe's stat block: the adventure's own, or else the GameSet's ready-made one of that id (VTTER-156). */
export function foeBlock(gameSet: string, enemies: Enemy[], id: string): Enemy | undefined {
  const own = enemies.find(e => e.id === id)
  if (own) return own
  const ready = libraryOf(gameSet)?.enemies.entries.find(e => e.id === id)
  return ready && enemyFromLibrary(ready)
}

/** Where the foes of a Game's adventure come from: its stat blocks, and its scenes. */
export interface FightCast { enemies: Enemy[]; scenes: Scene[] }

/**
 * Applies a fight change to the live state. Throws FightError (403, 400, 409) or RuleError (400) when it can't be
 * made; the handler turns them into answers.
 */
export function runFightChange(body: FightBody, ctx: {
  gameSet: string
  /** The Game's settings, every one with its value: they win over what the request says. */
  settings: Record<string, string>
  gm: boolean
  owner: string
  seats: FightSeat[]
  state: LiveState
  cast: FightCast | null
  /** The tokens on the stage map, for a fight started from them (VTTER-306) or joined by more (VTTER-305), and an action's range (VTTER-240). */
  on?: FightStage | null
  /** Who fights beside the characters, given what the last fight left of them (VTTER-232). */
  allies?: (state: LiveState) => FightAlly[]
  rng: () => number
}): { state: LiveState; what: string } & FightNews {
  const rules = fightRulesOf(ctx.gameSet)
  if (!rules) throw new FightError(400, 'This game has no fights')
  const viewer: Viewer = { id: ctx.owner, gm: ctx.gm }
  const current = ctx.state.fight
  if (body.do === 'start') {
    if (!ctx.gm) throw new FightError(403, 'Only the Game Master starts a fight')
    if (current && !current.state.over) throw new FightError(409, 'A fight is already under way')
    const enemies = ctx.cast?.enemies ?? []
    // The foes picked on the map come first among those of their kind, in the map's order, as its tokens are numbered.
    const picked = pickedFoes(body.tokens ?? [], ctx.on ?? null)
    const places = body.show && picked.length ? shownPlaces(ctx.state, ctx.on!, picked.map(p => p.token)) : undefined
    const asked = body.foes.map(f => ({ ...f }))
    for (const p of picked) {
      const same = asked.find(f => f.id === p.entry)
      if (same) same.count++
      else asked.push({ id: p.entry, count: 1 })
    }
    const foes: FightFoe[] = asked.map(f => {
      const block = foeBlock(ctx.gameSet, enemies, f.id)
      if (!block) throw new FightError(400, `"${f.id}" isn't one of this adventure's foes or this game's`)
      return { id: f.id, name: block.name, count: f.count, block: block as unknown as Record<string, unknown> }
    })
    const { rest: _over, ...story } = afterFight(ctx.state).story ?? {}
    const state: LiveState = { ...ctx.state, story, ...(places ? { places } : {}) }
    const fight = buildFight(rules, {
      characters: ctx.seats.map(s => fighterFrom(s, ctx.state, ctx.gameSet)),
      foes,
      allies: ctx.allies?.(state) ?? [],
      table: tableNow(ctx.state, ctx.gameSet),
      setup: { ...body.setup, ...Object.fromEntries(rules.def.setup.filter(s => Object.hasOwn(ctx.settings, s.game)).map(s => [s.game, ctx.settings[s.game]])) },
    }, ctx.rng)
    if (body.tokens && ctx.on) {
      const joins: Record<string, string> = {}
      const free = fightFoes(ctx.gameSet, { ...state, fight })
      for (const p of picked) joins[free.splice(free.findIndex(f => f.entry === p.entry), 1)[0]!.id] = p.token
      fight.tokens = { [ctx.on.mapId]: joins }
      fight.picked = [ctx.on.mapId]
    }
    const news = newsOf(rules, undefined, fight)
    return { state: { ...state, fight }, ...news, events: ['A fight starts', ...news.events], what: 'A fight started' }
  }
  if (body.do === 'enter' && !ctx.gm) throw new FightError(403, 'Only the Game Master adds to a fight')
  if (body.do === 'leave' && !ctx.gm) throw new FightError(403, 'Only the Game Master takes a foe out of a fight')
  if (!current) throw new FightError(400, 'There is no fight')
  if (body.do === 'end') {
    if (!ctx.gm) throw new FightError(403, 'Only the Game Master ends a fight')
    return { state: withoutFight(rules, current, ctx.state, ctx.gameSet, lineAfter(current), 'The GM ended the fight'), events: ['The fight ended'], gmEvents: [], what: 'The fight ended' }
  }
  if (body.do === 'enter') return bringIn(rules, current, body, ctx)
  if (body.do === 'leave') return takeOut(current, body.entity, ctx)
  const next = applyFight(rules, current, body, viewer, ctx.rng, fieldFor(current, ctx.state, ctx.gm, ctx.on ?? null))
  return movedOn(rules, current, next, { ...ctx, state: raised(rules, carried(ctx.state, current, next, ctx.on ?? null), current, next, ctx.on ?? null) }, body.do === 'share' ? body.rolls : undefined)
}

/** The state with every token a rule moved put where whoever used it picked (VTTER-359). */
function carried(state: LiveState, before: Fight, after: Fight, on: FightStage | null): LiveState {
  const moves = on ? movedBy(before, after) : []
  if (!on || !moves.length) return state
  const tokens = tokensOf(after, state, on)
  const places = { ...state.places?.[on.mapId] }
  for (const { entity, to } of moves) {
    const token = tokens[entity]
    if (token !== undefined) places[token] = { ...places[token], at: to }
  }
  return { ...state, places: { ...state.places, [on.mapId]: settled(places, on.pieces) } }
}

/** The state with every wall an action raised standing on the map (VTTER-372). */
const raised = (rules: FightRules, state: LiveState, before: Fight, after: Fight, on: FightStage | null): LiveState =>
  (on ? raise(state, on.mapId, raisedBy(rules, before, after), () => crypto.randomUUID().slice(0, 8)) : state)

/** A character at the table as the engine takes one into a fight, with its live values. */
const fighterFrom = (s: FightSeat, state: LiveState, gameSet: string): FightCharacter => ({
  id: s.characterId, name: s.sheet.name, owner: s.memberId, sheet: s.sheet as unknown as Record<string, unknown>,
  maxima: maximaOf(s.sheet, gameSet),
  live: (state.characters[s.characterId]?.values ?? {}) as Record<string, LiveValue>,
})

/** The fight after a request. With the Game's setting on, everyone may read the numbers its rolls had to meet, and never an earlier roll's. */
function movedOn(rules: FightRules, before: Fight, after: Fight, ctx: { gameSet: string; settings: Record<string, string>; state: LiveState }, shared?: number[]): ReturnType<typeof runFightChange> {
  const next = !shared && showsTargets(ctx.settings, ctx.gameSet) ? openTargets(before, after) : after
  return { state: mirror(rules, next, ctx.state, ctx.gameSet), ...newsOf(rules, before, next, shared), what: 'The fight moved on' }
}

/**
 * The fight gone on by itself after any change at the table, as far as its GameSet says it does (VTTER-360): hands drawn, a turn
 * started, and a spent round ended. Null with nothing to do.
 */
export function fightGoesOn(state: LiveState, ctx: { gameSet: string; settings: Record<string, string>; rng: () => number; thrower?: Viewer }): ReturnType<typeof runFightChange> | null {
  const rules = fightRulesOf(ctx.gameSet)
  if (!rules || !state.fight) return null
  const next = runOn(rules, state.fight, state.autoDraw ?? [], ctx.rng, ctx.thrower)
  return next === state.fight ? null : movedOn(rules, state.fight, next, { ...ctx, state })
}

/** The table with a fight that is over closed, where the GameSet has it close by itself. `before` is the fight as the change found it. */
export function closeFight(state: LiveState, gameSet: string, before: Fight | undefined): LiveState | null {
  const rules = fightRulesOf(gameSet)
  if (!rules?.def.byItself?.end || !state.fight?.state.over) return null
  return withoutFight(rules, state.fight, state, gameSet, before ? lineAfter(before) : 0, 'The fight ended')
}

/** What a fight change is called when the GM may take it back (VTTER-337): `told` is for everyone, where everyone may know it. */
export function fightChangeName(gameSet: string, before: LiveState, body: FightBody): { label: string; told?: string } {
  const all = (label: string) => ({ label, told: label })
  if (body.do === 'start') return all('The fight starts')
  if (body.do === 'end') return all('The fight ends')
  if (body.do === 'enter') {
    const foes = body.foes.reduce((n, f) => n + f.count, body.tokens.length)
    if (!body.who.length) return all(foes > 1 ? 'Foes join the fight' : 'A foe joins the fight')
    return all(foes + body.who.length > 1 ? 'Fighters join the fight' : 'Someone joins the fight')
  }
  if (body.do === 'leave') return all(`${before.fight!.names[body.entity] ?? 'A foe'} leaves the fight`)
  const { text, open } = requestText(fightRulesOf(gameSet)!, before.fight!, body)
  return open ? all(text) : { label: text }
}

/** Whoever the GM names joins the fight under way (VTTER-353): a foe on the map as its own token (VTTER-305), others with none. */
function bringIn(
  rules: FightRules, current: Fight, body: Extract<FightBody, { do: 'enter' }>,
  ctx: { gameSet: string; state: LiveState; seats: FightSeat[]; cast: FightCast | null; on?: FightStage | null; allies?: (state: LiveState) => FightAlly[] },
): ReturnType<typeof runFightChange> {
  const on = ctx.on ?? null
  const picked = pickedFoes(body.tokens, on)
  const joins = (on && current.tokens?.[on.mapId]) ?? {}
  if (picked.some(p => Object.values(joins).includes(p.token))) throw new FightError(400, 'One of those is already in the fight')
  const coming = body.foes.reduce((n, f) => n + f.count, picked.length)
  if (coming && fightFoes(ctx.gameSet, ctx.state).length + coming > MAX_FOES_IN_ALL) throw new FightError(400, `A fight holds at most ${MAX_FOES_IN_ALL} foes`)
  const foeOf = (id: string, count: number): FightFoe => {
    const block = foeBlock(ctx.gameSet, ctx.cast?.enemies ?? [], id)
    if (!block) throw new FightError(400, `"${id}" isn't one of this adventure's foes or this game's`)
    return { id, name: block.name, count, block: block as unknown as Record<string, unknown> }
  }
  const kinds = [...new Set(picked.map(p => p.entry))].map(id => {
    const mine = picked.filter(p => p.entry === id).map(p => p.token)
    const foe = foeOf(id, mine.length)
    // Every member reads a fighter's name, so a name of the author's own for a token stays with the GM.
    const names = mine.map(t => on!.pieces.find(p => p.id === t)!.name).map(n => (n === foe.name || /^ \d+$/.test(n.replace(foe.name, '')) ? n : foe.name))
    return { tokens: mine, names, foe }
  })
  const missing = missingFrom(current, ctx)
  if (body.who.some(id => ![...missing.characters.map(c => c.characterId), ...missing.allies.map(a => a.id)].includes(id))) {
    throw new FightError(400, "One of those is already in the fight or isn't at this table")
  }
  const characters = missing.characters.filter(c => body.who.includes(c.characterId))
  const arrivals: Arrivals = {
    foes: [...kinds, ...body.foes.map(f => ({ foe: foeOf(f.id, f.count) }))],
    characters: characters.map(c => fighterFrom(c, ctx.state, ctx.gameSet)),
    // A character's allies come with it.
    allies: missing.allies.filter(a => body.who.includes(a.id) || characters.some(c => c.characterId === a.leader)),
  }
  const { fight, ids } = enterFight(rules, current, arrivals)
  const inOrder = kinds.flatMap(k => k.tokens)
  const next: Fight = on ? {
    ...fight,
    tokens: { ...fight.tokens, [on.mapId]: { ...joins, ...Object.fromEntries(inOrder.map((token, i) => [ids[i], token])) } },
    // The GM picked these, so showing another never moves them.
    picked: [...new Set([...fight.picked ?? [], on.mapId])],
  } : fight
  const places = body.show && inOrder.length ? shownPlaces(ctx.state, on!, inOrder) : undefined
  const joined: LiveState = { ...ctx.state, ...(places ? { places } : {}), fight: next }
  const what = `${ids.map(id => next.names[id]).join(', ')} ${ids.length > 1 ? 'join' : 'joins'} the fight`
  // What a newcomer holds is out of the bag, which the fight counts for itself.
  const state = characters.length ? fightFollowsTable(joined, ctx.gameSet, characters.map(c => c.characterId)) : joined
  return { state, events: [what], gmEvents: [], what }
}

/** The characters at the table, and their allies, who aren't in the fight. */
function missingFrom(fight: Fight, ctx: { state: LiveState; seats: FightSeat[]; allies?: (state: LiveState) => FightAlly[] }) {
  return {
    characters: ctx.seats.filter(s => !fight.state.entities.some(e => e.id === s.characterId)),
    allies: (ctx.allies?.(ctx.state) ?? []).filter(a => !fight.state.entities.some(e => e.id === a.id && e.inPlay)),
  }
}

/** A foe leaves the fight and its token stays where it is (VTTER-353): one added by mistake, or one that fled. */
function takeOut(current: Fight, entity: string, ctx: { gameSet: string; state: LiveState }): ReturnType<typeof runFightChange> {
  if (current.state.over) throw new FightError(400, 'The fight is over')
  if (current.pending) throw new FightError(409, 'Finish what is under way first')
  if (!fightFoes(ctx.gameSet, ctx.state).some(f => f.id === entity) || !current.state.entities.some(e => e.id === entity && e.inPlay)) {
    throw new FightError(400, "That isn't a foe in this fight")
  }
  const what = `${current.names[entity] ?? entity} leaves the fight`
  return { state: { ...ctx.state, fight: removeFoes(current, [entity]) }, events: [what], gmEvents: [], what }
}

/** Who the GM may add to the fight under way (VTTER-353), and when they first act. Undefined with none. For the GM alone. */
export function joiningView(gameSet: string, ctx: { state: LiveState; seats: FightSeat[]; cast: { enemies: { id: string; name: string }[] } | null; on: FightStage | null; allies: (state: LiveState) => FightAlly[] }) {
  const { fight } = ctx.state
  const rules = fightRulesOf(gameSet)
  if (!rules || !fight || fight.state.over) return undefined
  const { characters, allies } = missingFrom(fight, ctx)
  return {
    when: rules.def.arrivals ?? 'next-round' as const,
    foes: (ctx.cast?.enemies ?? []).map(e => ({ id: e.id, name: e.name })),
    // An ally of someone who isn't in it either comes with them.
    who: [
      ...characters.map(c => ({ id: c.characterId, name: c.sheet.name })),
      ...allies.filter(a => !characters.some(c => c.characterId === a.leader)).map(a => ({ id: a.id, name: a.name, ally: true as const })),
    ],
    ...(ctx.on ? { tokens: foesToBring(gameSet, ctx.state, ctx.on) } : {}),
  }
}

/** The foes on the stage map that aren't in the fight under way, for the GM to bring in (VTTER-305). None with no fight. */
export function foesToBring(gameSet: string, state: LiveState, on: FightStage | null) {
  if (!on || !state.fight || state.fight.state.over || !fightRulesOf(gameSet)) return []
  const inIt = new Set(Object.values(state.fight.tokens?.[on.mapId] ?? {}))
  return foesToPick(gameSet, state, on).filter(p => !inIt.has(p.id) && p.skip !== 'ally')
}

/** The fighters whose tokens left the stage map (VTTER-305): the foes among them leave the fight, and nobody keeps such a token. */
export function dropTokens(gameSet: string, state: LiveState, mapId: string, gone: string[]): { state: LiveState; left: string[] } {
  const { fight } = state
  const joins = fight?.tokens?.[mapId]
  if (!fight || !joins || !Object.values(joins).some(t => gone.includes(t))) return { state, left: [] }
  const foes = new Set(fightFoes(gameSet, state).map(f => f.id))
  const left = fight.state.over ? [] : fight.state.entities.filter(e => e.inPlay && foes.has(e.id) && gone.includes(joins[e.id] ?? '')).map(e => e.id)
  const after = removeFoes(fight, left)
  const kept = Object.fromEntries(Object.entries(after.tokens![mapId]!).filter(([, t]) => !gone.includes(t)))
  return { state: { ...state, fight: { ...after, tokens: { ...after.tokens, [mapId]: kept } } }, left: left.map(id => fight.names[id] ?? id) }
}

/** The foe each picked token is, in the map's order. */
function pickedFoes(tokens: string[], on: FightStage | null): { token: string; entry: string }[] {
  if (!tokens.length) return []
  if (!on) throw new FightError(400, 'There is no map with tokens on the stage')
  const foes = foesOnMap(on.pieces)
  if (tokens.some(t => !foes.some(f => f.id === t))) throw new FightError(400, "One of those tokens isn't a foe on this map")
  return foes.filter(f => tokens.includes(f.id)).map(f => ({ token: f.id, entry: f.entry }))
}

/** The places with these tokens shown to the players (VTTER-352). One that is GM-only on the map can't be. */
function shownPlaces(state: LiveState, on: FightStage, tokens: string[]): NonNullable<LiveState['places']> {
  const secret = on.pieces.find(p => p.concealed && tokens.includes(p.id))
  if (secret) throw new FightError(400, `${secret.name} is GM-only or Hidden on the map, so it can't be shown`)
  const here = state.places?.[on.mapId] ?? {}
  return { ...state.places, [on.mapId]: { ...here, ...Object.fromEntries(tokens.map(t => [t, { ...here[t], shown: true }])) } }
}

/** The tokens that are one of the adventure's foes, each with its id there. */
const foesOnMap = <T extends Piece>(pieces: T[]) => pieces.flatMap(p => (p.kind === 'entity' && p.cast?.list === 'enemies' ? [{ ...p, entry: p.cast.id }] : []))

/** The stage's tokens, saying which are marked as out. */
function marked(gameSet: string, pieces: Piece[]) {
  const mark = outMark(pieceRulesOf(gameSet)!)
  return pieces.map(p => ({ ...p, out: mark !== undefined && p.flags.includes(mark.id) }))
}

/** The foes standing on the stage map, for the GM to start a fight with (VTTER-306). `skip` is why one isn't ticked at first. */
function foesToPick(gameSet: string, state: LiveState, on: FightStage) {
  const pieces = marked(gameSet, on.pieces)
  const allies = (state.story?.allies ?? []).map(a => ({ id: allyId(a), name: a.name, who: { list: a.list, id: a.id } }))
  const theirs = new Set(Object.values(joinTokens(allies, pieces)))
  return foesOnMap(pieces).map(p => {
    const skip = p.out ? 'out' as const : p.concealed ? 'concealed' as const : theirs.has(p.id) ? 'ally' as const : undefined
    return { id: p.id, entry: p.entry, name: p.name, shown: p.shown, ...(skip ? { skip } : {}) }
  })
}

/** What the GM may start a fight with: the setup choices that aren't the Game's own settings, the adventure's foes, the current scene's, and those on the stage map. */
export function fightSetupView(gameSet: string, cast: FightCast | null, state: LiveState, on: FightStage | null = null) {
  const { sceneId } = state.stage
  const rules = fightRulesOf(gameSet)
  if (!rules) return null
  const settled = new Set(gameSettingsOf(gameSet).map(s => s.id))
  const scene = sceneId ? cast?.scenes.find(s => s.id === sceneId) : undefined
  return {
    setup: rules.def.setup.filter(s => !settled.has(s.game)).map(s => ({ game: s.game, label: s.label, options: Object.entries(s.options).map(([id, label]) => ({ id, label })) })),
    foes: (cast?.enemies ?? []).map(e => ({ id: e.id, name: e.name })),
    scene: (scene?.enemies ?? []).map(e => ({ id: e.id, count: e.count })),
    ...(on ? { tokens: foesToPick(gameSet, state, on) } : {}),
  }
}

/** The foes in the fight, each with the adventure's id for it. Everyone at the table sees every one of them in the tracker. */
export function fightFoes(gameSet: string, state: LiveState): { id: string; entry: string }[] {
  const table = fightRulesOf(gameSet)?.def.foes.table
  return (state.fight?.state.entities ?? []).filter(e => e.table === table).map(e => ({ id: e.id, entry: e.row }))
}

/** The tokens on the stage map, and which map it is, with its size and the rules for tokens on it. */
export interface FightStage { mapId: string; pieces: Piece[]; map?: Grid; rules?: PieceRules }

/** The fighter in play a token is on this map, or undefined. */
function fighterOf(fight: Fight | undefined, mapId: string, token: string): string | undefined {
  if (!fight || fight.state.over) return undefined
  return fight.state.entities.find(e => e.inPlay && (token === `c:${e.id}` || fight.tokens?.[mapId]?.[e.id] === token))?.id
}

/**
 * A token moved on the map (VTTER-307): in a fight, that takes the action the GameSet's `turns` name for it, and for the GM only on
 * the turn of a foe or of their own character, while it has one (VTTER-354). Gives the
 * state with it taken, or null when a move costs nothing. Throws when the fighter can't, and then the token stays too.
 */
export function moveInFight(state: LiveState, mapId: string, token: string, ctx: { gameSet: string; settings: Record<string, string>; owner: string; gm?: boolean; rng: () => number }): ReturnType<typeof runFightChange> | null {
  const rules = fightRulesOf(ctx.gameSet)
  const id = fighterOf(state.fight, mapId, token)
  if (!rules || !state.fight || id === undefined) return null
  const next = (ctx.gm ? moveByGm : moveFighter)(rules, state.fight, id, { id: ctx.owner, gm: ctx.gm ?? false }, ctx.rng)
  if (next === state.fight) return null
  return movedOn(rules, state.fight, next, { ...ctx, state })
}

/** The tokens with how far each goes in one Move now, as a fight's rules lengthen or shorten it (VTTER-359): never less than nothing. */
export function stridesInFight<P extends Pick<Piece, 'id' | 'speed'>>(gameSet: string, state: LiveState, mapId: string, pieces: P[]): P[] {
  const rules = fightRulesOf(gameSet)
  const { fight } = state
  if (!rules || !fight) return pieces
  return pieces.map(p => {
    const id = p.speed === undefined ? undefined : fighterOf(fight, mapId, p.id)
    return id === undefined ? p : { ...p, speed: Math.max(0, p.speed! + strideOf(rules, fight, id)), ...(passesFoes(rules, fight, id) ? { passes: true as const } : {}) }
  })
}

/** Whether a player's token could move now, as far as a fight goes. */
export function canMoveInFight(gameSet: string, state: LiveState, mapId: string, token: string): boolean {
  const rules = fightRulesOf(gameSet)
  const id = fighterOf(state.fight, mapId, token)
  return !rules || !state.fight || id === undefined || mayMove(rules, state.fight, id)
}

/** Whether a character may open or shut a door now, and try a lock, as far as a fight goes (VTTER-209): only on their own turn in one. */
export function doorTurn(gameSet: string, state: LiveState, mapId: string, token: string): { acts: boolean; unlocks: boolean } {
  const rules = fightRulesOf(gameSet)
  const id = fighterOf(state.fight, mapId, token)
  if (!rules || !state.fight || id === undefined) return { acts: true, unlocks: true }
  return { acts: state.fight.state.turn.active === id, unlocks: mayUnlock(rules, state.fight, id) }
}

/** A character tries a lock (VTTER-209): in a fight, that takes the action the GameSet's `turns` name for it. Null when it costs nothing. */
export function takeUnlock(state: LiveState, mapId: string, token: string, ctx: { gameSet: string; settings: Record<string, string>; owner: string; gm: boolean; rng: () => number }): ReturnType<typeof runFightChange> | null {
  const rules = fightRulesOf(ctx.gameSet)
  const id = fighterOf(state.fight, mapId, token)
  if (!rules || !state.fight || id === undefined) return null
  const next = unlockFighter(rules, state.fight, id, { id: ctx.owner, gm: ctx.gm }, ctx.rng)
  return next === state.fight ? null : movedOn(rules, state.fight, next, { ...ctx, state })
}

/** Which token each fighter is. */
const tokensOf = (fight: Fight, state: LiveState, on: FightStage) => theirTokens(fight, state, true, on)

/** Which token each fighter is, as far as this member may know. */
const theirTokens = (fight: Fight, state: LiveState, gm: boolean, on: FightStage) =>
  tokensFor(fight.tokens?.[on.mapId] ?? {}, fight.state.entities.map(e => e.id).filter(id => state.characters[id]), on.pieces, gm)

/**
 * Where the fighters stand, for measuring range (VTTER-240): only those whose token this member may see, so neither what they
 * are offered nor a refusal can tell of a hidden one. Undefined with no map up, or where the GameSet measures no ranges.
 */
function fieldFor(fight: Fight, state: LiveState, gm: boolean, on: FightStage | null): FightField | undefined {
  if (!on?.map || on.rules?.movement !== 'hex' || !on.rules.ranges.length) return undefined
  const grid = { width: on.map.width, height: on.map.height }
  const { map, rules, pieces } = on
  const hexes = new Map(pieces.map(p => [p.id, p.at]))
  const tokens = theirTokens(fight, state, gm, on)
  const at = Object.fromEntries(Object.entries(tokens).flatMap(([id, token]) => {
    const hex = hexes.get(token)
    return hex === null || hex === undefined || hex >= hexCount(grid) ? [] : [[id, hex] as const]
  }))
  return {
    grid, ranges: rules.ranges, ...(rules.measure ? { hex: rules.measure.hex } : {}), at,
    goes: (id, { zones, within, jumps, thrown, away }, all) => {
      const piece = pieces.find(p => p.id === tokens[id])
      if (!piece || at[id] === undefined) return []
      const hexes = zones ?? rules.ranges.find(b => b.id === within)?.max ?? 0
      const around = obstacles(rules, all || gm ? pieces : pieces.filter(p => p.shown), piece, state.walls?.[on.mapId])
      const from = away === undefined ? undefined : at[away]
      return carriedTo(rules, map as PieceMap, at[id], { hexes, jumps, thrown, ...(from === undefined ? {} : { away: from }) }, around)
    },
  }
}

/** The state with its fighters joined to the tokens on the stage map (VTTER-262), after either may have changed. */
export function joinFightTokens(gameSet: string, state: LiveState, on: FightStage | null): LiveState {
  if (!state.fight || !on) return state
  const { fight } = state
  const had = fight.tokens?.[on.mapId]
  const picked = fight.picked?.includes(on.mapId) ?? false
  const gone = new Set(fight.state.entities.filter(e => !e.inPlay).map(e => e.id))
  const fighters: CastFighter[] = [
    // Someone who came over from the foes is still the token they were.
    ...(state.story?.allies ?? []).filter(a => fight.names[allyId(a)])
      .map(a => ({ id: allyId(a), name: a.name, who: { list: a.list, id: a.id }, out: gone.has(allyId(a)), picked: picked && had?.[allyId(a)] !== undefined })),
    ...fightFoes(gameSet, state).map(f => ({ id: f.id, name: fight.names[f.id] ?? f.id, who: { list: 'enemies' as const, id: f.entry }, out: gone.has(f.id), picked })),
  ]
  // Those with a token of their own already come first, so nobody else takes it.
  fighters.sort((a, b) => Number(b.picked) - Number(a.picked))
  return { ...state, fight: { ...fight, tokens: { ...fight.tokens, [on.mapId]: joinTokens(fighters, marked(gameSet, on.pieces), had) } } }
}

/** Every token of the fight, on every map it has been on, and whether its fighter is out of play. */
function tokensInFight(state: LiveState): { mapId: string; token: string; out: boolean }[] {
  const { fight } = state
  if (!fight) return []
  return Object.entries(fight.tokens ?? {}).flatMap(([mapId, joins]) => fight.state.entities.flatMap(e => {
    const token = state.characters[e.id] ? `c:${e.id}` : joins[e.id]
    return token === undefined ? [] : [{ mapId, token, out: !e.inPlay }]
  }))
}

/** Whether a mark is the fight's to set (VTTER-306): it says who is out, and this token is one of its fighters. */
export const fightMarks = (gameSet: string, state: LiveState, mapId: string, token: string, mark: string): boolean =>
  outMark(pieceRulesOf(gameSet)!)?.id === mark && tokensInFight(state).some(t => t.mapId === mapId && t.token === token)

/**
 * The state with each fighter's token marked as out, or no longer, as the fight has it now (VTTER-306). What "out" means and
 * what the mark is called are the GameSet's: its `removedWhen`, and the mark of its map rules that says `out`. `stage` is read
 * only when a token is newly out, to keep it where it fell. The marks are the table's, so they stay when the fight ends.
 */
export async function markFightTokens(gameSet: string, state: LiveState, stage: () => Promise<FightStage | null>): Promise<LiveState> {
  const rules = pieceRulesOf(gameSet)
  const mark = rules && outMark(rules)
  if (!mark) return state
  const changed = tokensInFight(state).filter(t => (state.places?.[t.mapId]?.[t.token]?.flags?.includes(mark.id) ?? false) !== t.out)
  if (!changed.length) return state
  const on = changed.some(t => t.out) ? await stage() : null
  const places = { ...state.places }
  if (on) places[on.mapId] = settled(places[on.mapId] ?? {}, on.pieces)
  for (const { mapId, token, out } of changed) {
    const was = places[mapId]?.[token]
    places[mapId] = { ...places[mapId], [token]: { ...was, flags: withFlag(was?.flags, mark.id, out) } }
  }
  return { ...state, places }
}

/** The fight as this member may see it, or null with none under way. */
export function fightViewFor(gameSet: string, state: LiveState, owner: string, gm: boolean, on: FightStage | null = null) {
  const rules = fightRulesOf(gameSet)
  if (!rules || !state.fight) return null
  const tokens = on ? theirTokens(state.fight, state, gm, on) : undefined
  const view = fightView(rules, state.fight, { id: owner, gm }, fieldFor(state.fight, state, gm, on), tokens)
  return tokens ? { ...view, tokens } : view
}
