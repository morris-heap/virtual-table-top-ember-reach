// What a Game keeps of its adventure's story while it is played (VTTER-232): how each NPC and foe feels about the characters,
// who fights beside whom, the adventure's own counters, and the rest whoever runs the table has offered. What the steps
// of an attitude are, what a rest restores and what a roll is are the GameSet's (`attitudes`, `rests` and `rolls` in its
// adventure.json, run by the table engine), and the counters are the adventure's, so nothing here names any one game.
// Pure, with an injected RNG: the handler says who is asking. All of it but a revealed attitude, an ally and the rest on
// offer is GM-only: see `storyView`.
import { actAlone, canAlone, type AloneCharacter, type Asked } from '../../app/src/engine/gameset/between.ts'
import { joinFight, leaveFight, type FightAlly, type FightRules } from '../../app/src/engine/gameset/fight.ts'
import { RuleError } from '../../app/src/engine/gameset/run.ts'
import type { DieKind } from '../../app/src/engine/polyhedra.ts'
import type { AdventureDraft } from './adventure.ts'
import { CAST_LISTS, type CastList, type CastRef } from './cast.ts'
import { allyId, fightRulesOf, liveShapes } from './fight.ts'
import type { FreeThrow } from './free-throws.ts'
import { adventureRulesOf, type AttitudeRules, type RestRule } from './gameset.ts'
import { liveDefinition, type LiveProp, type LiveValue } from './live-props.ts'
import { maximaOf, type CharacterLive, type LiveState } from './live.ts'
import { fail, int, obj, oneOf, text, type CharacterSheet } from './sheet.ts'
import type { ImprovisedScene } from './scenes.ts'
import type { RollCard } from './table-log.ts'

/** Someone from the adventure who has come over to a character's side. `name` is kept as it was. */
export interface Ally extends CastRef { name: string; characterId: string }

export interface OfferedRest {
  /** The change it was offered with, so each has its own. */
  n: number
  /** The GameSet's rest. */
  id: string
  /** Characters who have taken it. */
  done: string[]
  /** By character, where a rest being taken stopped to ask its player something. */
  asked?: Record<string, Asked>
}

/** Part of the live state, new with each run of the adventure. Every part is absent until something sets it. */
export interface Story {
  /** By `castKey`: a step the GM set, and whether the players know how they feel. */
  attitudes?: Record<string, { now?: string; shown?: true }>
  allies?: Ally[]
  /** By the adventure's counter id. */
  counters?: Record<string, number>
  rest?: OfferedRest
  /** Scenes the GM made up at the table (VTTER-156, scenes.ts), oldest first. The GM's alone. */
  scenes?: ImprovisedScene[]
  /** The scene that has ended, while the table is still in it. */
  ended?: string
  /** Every scene whose end has moved the counters. */
  counted?: string[]
}

export const castKey = (ref: CastRef) => `${ref.list}/${ref.id}`

// --- Reading a request ---

export type StoryRequest =
  | { kind: 'cast'; ref: CastRef; attitude?: string; shown?: boolean; ally?: { characterId: string; on: boolean } }
  | { kind: 'counter'; id: string; value: number }
  | { kind: 'rest'; rest: RestRequest }

export type RestRequest =
  | { do: 'offer'; id: string }
  | { do: 'close' }
  | { do: 'take'; n: number; characterId: string }
  | { do: 'answer'; n: number; characterId: string; value: string | number }
  /** A roll of the GameSet's that a character makes by itself. */
  | { do: 'roll'; characterId: string; action: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/
const uuid = (v: unknown, field: string) => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : fail(`${field} must be a UUID`)) as string
const word = (v: unknown, field: string) => (typeof v === 'string' && NAME.test(v) ? v : fail(`${field} must be a name`)) as string
const flag = (v: unknown, field: string) => (typeof v === 'boolean' ? v : fail(`${field} must be true or false`)) as boolean

export const STORY_KINDS = ['cast', 'counter', 'rest'] as const

/** Reads a story change, field by field. It never holds what a die shows or what a rest gives back. */
export function parseStory(kind: (typeof STORY_KINDS)[number], raw: unknown, gameSet: string): StoryRequest {
  const rules = adventureRulesOf(gameSet)
  const b = obj(raw, kind)
  if (kind === 'counter') return { kind, id: word(b.id, 'counter.id'), value: int(b.value, 'counter.value', 0, Number.MAX_SAFE_INTEGER) }
  if (kind === 'cast') {
    const steps = rules?.attitudes?.options.map(o => o.id) ?? (fail('Nobody has an attitude in this game') as never)
    const ref: CastRef = { list: oneOf(b.list, 'cast.list', [...CAST_LISTS], '') as CastList, id: word(b.id, 'cast.id') }
    if (!ref.list) fail('cast.list is missing')
    if ([b.attitude, b.shown, b.ally].filter(v => v !== undefined).length !== 1) fail('cast needs one of attitude, shown or ally')
    if (b.attitude !== undefined) return { kind, ref, attitude: oneOf(b.attitude, 'cast.attitude', steps, steps[0]) }
    if (b.shown !== undefined) return { kind, ref, shown: flag(b.shown, 'cast.shown') }
    const a = obj(b.ally, 'cast.ally')
    return { kind, ref, ally: { characterId: uuid(a.characterId, 'cast.ally.characterId'), on: flag(a.on, 'cast.ally.on') } }
  }
  const about = () => ({ n: int(b.n, 'rest.n', 0, Number.MAX_SAFE_INTEGER), characterId: uuid(b.characterId, 'rest.characterId') })
  const listed = (v: unknown, field: string, ids: string[]) => (ids.includes(v as string) ? v : fail(`This game has no such ${field}`)) as string
  switch (b.do) {
    case 'offer': return { kind, rest: { do: b.do, id: listed(b.id, 'rest', (rules?.rests ?? []).map(r => r.id)) } }
    case 'close': return { kind, rest: { do: b.do } }
    case 'take': return { kind, rest: { do: b.do, ...about() } }
    case 'answer': return {
      kind, rest: { do: b.do, ...about(), value: typeof b.value === 'number' ? int(b.value, 'rest.value', 0, 10_000) : text(b.value, 'rest.value', { min: 1, max: 60 }) },
    }
    case 'roll': return { kind, rest: { do: b.do, characterId: uuid(b.characterId, 'rest.characterId'), action: listed(b.action, 'roll', (rules?.rolls ?? []).map(r => r.action)) } }
    default: return fail('rest.do is unknown') as never
  }
}

/** What only the GM may ask for. */
export const isGmStory = (req: StoryRequest) => req.kind !== 'rest' || req.rest.do === 'offer' || req.rest.do === 'close'

// --- How someone feels ---

type Cast = Pick<AdventureDraft, 'npcs' | 'enemies'>
export type StoryAdventure = Cast & Pick<AdventureDraft, 'counters'>

/** How someone feels now: what the GM set, else what the adventure says, else where the GameSet starts them. */
export function attitudeOf(rules: AttitudeRules, story: Story, ref: CastRef, cast: Cast): { id: string; label: string; shown: boolean } {
  const kept = story.attitudes?.[castKey(ref)]
  const known = (id: unknown) => rules.options.find(o => o.id === id)
  const at = known(kept?.now) ?? (ref.list === 'npcs' ? known(cast.npcs.find(n => n.id === ref.id)?.attitude) ?? known(rules.default) : known(rules.enemy)) ?? rules.options[0]
  return { id: at.id, label: at.label, shown: kept?.shown === true }
}

const stepOf = (rules: AttitudeRules, id: string) => rules.options.findIndex(o => o.id === id)
const willing = (rules: AttitudeRules, id: string) => !!rules.allies && stepOf(rules, id) >= stepOf(rules, rules.allies.from)

/** Whether someone can fight for a character: only one with a stat block can, in a game that has allies in its fights. */
const fights = (rules: FightRules | undefined, ref: CastRef) => ref.list === 'enemies' && !!rules?.def.allies

const sameAlly = (a: Ally, ref: CastRef, characterId: string) => a.list === ref.list && a.id === ref.id && a.characterId === characterId

// --- Running a change ---

export interface StoryCharacter { characterId: string; memberId: string; sheet: CharacterSheet }

/** Thrown when someone else's character would be rested or rolled for. */
export class NotYourCharacter extends Error {}

export interface StoryOutcome {
  state: LiveState
  events: (string | RollCard)[]
  /** For the GM's log alone. */
  gmEvents: string[]
  /** What everyone may read of it. Undefined when only the GM need know that anything changed. */
  what?: string
}

const FIGHTING = 'End the fight first'

/** Applies a story change. Throws a ValidationError, a FightError or a RuleError when it can't be done. */
export function runStory(req: StoryRequest, ctx: {
  gameSet: string
  /** The change this is. */
  n: number
  by: string
  gm: boolean
  state: LiveState
  characters: StoryCharacter[]
  adventure: StoryAdventure | null
  rng: () => number
}): StoryOutcome {
  const { state, gameSet } = ctx
  const story = state.story ?? {}
  const nameOf = (id: string) => ctx.characters.find(c => c.characterId === id)?.sheet.name ?? 'A character'

  if (req.kind === 'counter') {
    const counter = ctx.adventure?.counters?.find(c => c.id === req.id) ?? (fail('This adventure has no such counter') as never)
    if (req.value > counter.max) fail(`${counter.label} goes up to ${counter.max}`)
    const moved = moveCounter(story, counter, req.value)
    return { state: { ...state, story: moved.story }, events: [], gmEvents: moved.said }
  }

  if (req.kind === 'cast') {
    const rules = adventureRulesOf(gameSet)?.attitudes ?? (fail('Nobody has an attitude in this game') as never)
    const { ref } = req
    const cast = ctx.adventure ?? (fail("This Game's adventure is no longer available") as never)
    const who = cast[ref.list].find(x => x.id === ref.id) ?? (fail("They aren't in this Game's adventure") as never)
    const before = attitudeOf(rules, story, ref, cast)
    const keep = (patch: { now?: string; shown?: true }): Story => ({ ...story, attitudes: { ...story.attitudes, [castKey(ref)]: patch } })
    const kept = story.attitudes?.[castKey(ref)] ?? {}
    // What the players know changes only for someone they can see.
    const seen = ref.list === 'npcs' && (state.stage.npcs ?? []).includes(ref.id)
    const what = 'Who is in the scene changed'
    if (req.shown !== undefined) {
      const { shown: _was, ...rest } = kept
      return { state: { ...state, story: keep(req.shown ? { ...rest, shown: true } : rest) }, events: [], gmEvents: [], ...(seen ? { what } : {}) }
    }
    if (req.attitude !== undefined) {
      const next: LiveState = { ...state, story: keep({ ...kept, now: req.attitude }) }
      const label = rules.options.find(o => o.id === req.attitude)!.label
      const gmEvents = req.attitude === before.id ? [] : [`${who.name}: ${before.label} to ${label}`]
      // Someone who no longer feels that way leaves whoever they stood with.
      const left = willing(rules, req.attitude) ? [] : (story.allies ?? []).filter(a => a.list === ref.list && a.id === ref.id)
      const out = left.reduce(partWays, next)
      return {
        state: out, gmEvents, events: left.map(a => `${a.name} leaves ${nameOf(a.characterId)}`),
        ...(left.length ? { what: 'An ally left' } : seen && before.shown ? { what } : {}),
      }
    }
    const { characterId, on } = req.ally!
    const allies = story.allies ?? []
    if (!on) {
      const ally = allies.find(a => sameAlly(a, ref, characterId)) ?? (fail(`${who.name} isn't with that character`) as never)
      return { state: partWays(state, ally), events: [`${ally.name} leaves ${nameOf(characterId)}`], gmEvents: [], what: 'An ally left' }
    }
    const leader = ctx.characters.find(c => c.characterId === characterId) ?? (fail('That character is not at this table') as never)
    if (!rules.allies || !willing(rules, before.id)) fail(`${who.name} is ${before.label}, so they won't join a character`)
    if (allies.some(a => sameAlly(a, ref, characterId))) fail(`${who.name} is already with ${leader.sheet.name}`)
    if (allies.filter(a => a.characterId === characterId).length >= rules.allies!.perCharacter) fail(`${leader.sheet.name} can't have another ally`)
    // An NPC is one person. A foe's stat block may stand for several.
    if (ref.list === 'npcs' && allies.some(a => a.list === ref.list && a.id === ref.id)) fail(`${who.name} is already with someone`)
    const ally: Ally = { list: ref.list, id: ref.id, name: who.name, characterId }
    const next: LiveState = { ...state, story: { ...story, allies: [...allies, ally] } }
    const engine = fightRulesOf(gameSet)
    if (state.fight && !state.fight.state.over && fights(engine, ref)) {
      next.fight = joinFight(engine!, state.fight, fighterOf(ally, leader, who as unknown as Record<string, unknown>), ref.id)
    }
    return { state: next, events: [`${who.name} joins ${leader.sheet.name}`], gmEvents: [], what: 'An ally joined' }
  }

  return runRest(req.rest, ctx)
}

/** An ally leaves its character, and the fight if there is one. */
function partWays(state: LiveState, ally: Ally): LiveState {
  const story = { ...state.story, allies: (state.story?.allies ?? []).filter(a => a !== ally) }
  return { ...state, story, ...(state.fight ? { fight: leaveFight(state.fight, allyId(ally)) } : {}) }
}

const fighterOf = (ally: Ally, leader: StoryCharacter, block: Record<string, unknown>): FightAlly => ({
  id: allyId(ally), name: `${leader.sheet.name}'s ${ally.name}`, leader: leader.characterId, owner: leader.memberId, block,
})

/** The allies who go into a fight as it starts: those with a stat block whose character is at the table. */
export function fightAllies(gameSet: string, state: LiveState, characters: StoryCharacter[], cast: Pick<Cast, 'enemies'>): FightAlly[] {
  const rules = fightRulesOf(gameSet)
  return (state.story?.allies ?? []).filter(a => fights(rules, a)).flatMap(a => {
    const leader = characters.find(c => c.characterId === a.characterId)
    const block = cast.enemies.find(e => e.id === a.id)
    return leader && block ? [fighterOf(a, leader, block as unknown as Record<string, unknown>)] : []
  })
}

/** An author names a counter, so an id such as "constructor" must find nothing. */
export const countOf = (story: Story, id: string) => (story.counters && Object.hasOwn(story.counters, id) ? story.counters[id] : 0)

/** Sets a counter, and what the GM should know as it gets there. */
export function moveCounter(story: Story, counter: NonNullable<StoryAdventure['counters']>[number], to: number): { story: Story; said: string[] } {
  const from = countOf(story, counter.id)
  const value = Math.min(counter.max, Math.max(0, to))
  if (value === from) return { story, said: [] }
  const reached = counter.notes.filter(n => n.at > from && n.at <= value).map(n => n.text)
  return { story: { ...story, counters: { ...story.counters, [counter.id]: value } }, said: [`${counter.label}: ${value} of ${counter.max}${reached.length ? `. ${reached.join(' ')}` : ''}`] }
}

// --- Rests, and rolls between fights ---

export const aloneOf = (c: Pick<StoryCharacter, 'sheet'>, live: CharacterLive, gameSet: string): AloneCharacter => ({
  sheet: c.sheet as unknown as Record<string, unknown>, maxima: maximaOf(c.sheet, gameSet), live: live.values,
})

/** Whether the character has left play, by whatever the GameSet writes back as that. */
const leftPlay = (values: Record<string, LiveValue>, gameSet: string) =>
  liveDefinition(gameSet).character.some(p => p.writeBack === 'left-play' && values[p.id])

function runRest(req: RestRequest, ctx: Parameters<typeof runStory>[1]): StoryOutcome {
  const { state, gameSet } = ctx
  const story = state.story ?? {}
  const rules = adventureRulesOf(gameSet)
  if (req.do === 'close') {
    const { rest: _over, ...left } = story
    return { state: { ...state, story: left }, events: [], gmEvents: [], what: 'The rest is over' }
  }
  if (state.fight) fail(FIGHTING)
  if (req.do === 'offer') {
    const rest = rules!.rests!.find(r => r.id === req.id)!
    const what = `The Game Master offers a rest: ${rest.label}`
    return { state: { ...state, story: { ...story, rest: { n: ctx.n, id: req.id, done: [] } } }, events: [what], gmEvents: [], what }
  }

  const engine = fightRulesOf(gameSet) ?? (fail('This game has no rests') as never)
  const c = ctx.characters.find(x => x.characterId === req.characterId) ?? (fail('That character is not at this table') as never)
  if (c.memberId !== ctx.by && !ctx.gm) throw new NotYourCharacter("Only the character's player or the Game Master can do that")
  const { name } = c.sheet
  const shapes = liveShapes(gameSet)
  const mine = state.characters[c.characterId]
  if (leftPlay(mine.values, gameSet)) fail(`${name} has left play`)
  const props = liveDefinition(gameSet).character
  const throws = [...state.throws ?? []]
  const cards: RollCard[] = []
  /** One of the GameSet's rolls: its dice go to every stage and the log, and its values onto the character. */
  const rollFor = (live: CharacterLive, action: string): CharacterLive => {
    const out = actAlone(engine, aloneOf(c, live, gameSet), { action }, shapes, ctx.rng)
    if ('ask' in out) throw new RuleError('That roll asks a question the app can\'t put here')
    const label = rules?.rolls?.find(r => r.action === action)?.label ?? action
    for (const r of out.rolls) {
      if (r.sides === undefined) continue
      cards.push({ who: name, what: label, dice: [{ sides: r.sides, faces: [...r.dice] }], added: r.add ? [{ label: '', value: r.add }] : [], total: r.total })
    }
    return { ...live, values: { ...live.values, ...out.live } }
  }
  const thrown = () => {
    // One throw for the whole change, so its number is its own.
    if (!cards.length) return
    const dice: FreeThrow['dice'] = cards.flatMap(card => card.dice.map(d => ({ kind: `d${d.sides}` as DieKind, faces: d.faces })))
    throws.push({ n: ctx.n, by: ctx.by, who: name, dice, label: cards[0].what, total: cards[0].total })
  }
  const done = (live: CharacterLive, next: Story, label: string, gmEvents: string[]): StoryOutcome => {
    thrown()
    const said = changesText(props, mine.values, live.values)
    return {
      state: { ...state, characters: { ...state.characters, [c.characterId]: live }, throws, story: next },
      events: [...cards, `${name}: ${label}. ${said || 'Nothing changed'}`], gmEvents, what: `${name}: ${label}`,
    }
  }

  if (req.do === 'roll') return done(rollFor(mine, req.action), story, rules!.rolls!.find(r => r.action === req.action)!.label, [])

  const offered = story.rest
  if (!offered || offered.n !== req.n) return fail('That rest is no longer on offer') as never
  if (offered.done.includes(c.characterId)) fail(`${name} has already taken it`)
  const rest = rules?.rests?.find(r => r.id === offered.id) ?? (fail('This game has no such rest') as never)
  const about = aloneOf(c, mine, gameSet)
  if (!canRest(engine, about, rest)) fail(`${name} can't take that rest now`)
  const so = offered.asked?.[c.characterId]
  if (req.do === 'answer' && !so) fail('Nothing is asked')
  const out = actAlone(engine, about, rest, shapes, ctx.rng, req.do === 'answer' ? { ...so!, answers: [...so!.answers, req.value] } : undefined)
  const { [c.characterId]: _answered, ...asked } = offered.asked ?? {}
  if ('ask' in out) {
    return { state: { ...state, story: { ...story, rest: { ...offered, asked: { ...asked, [c.characterId]: out.so } } } }, events: [], gmEvents: [], what: `${name}: ${rest.label}` }
  }
  // What the rest needs is rolled once, now that it is taken.
  const needed = (rest.needs ?? []).reduce(rollFor, mine)
  const live = { ...needed, values: { ...needed.values, ...out.live } }
  let next: Story = { ...story, rest: { ...offered, done: [...offered.done, c.characterId], asked } }
  const gmEvents: string[] = []
  // Time passes once for everyone, with the first to rest.
  if (!offered.done.length) {
    for (const counter of ctx.adventure?.counters ?? []) {
      const by = counter.rests[rest.id] ?? 0
      if (!by) continue
      const moved = moveCounter(next, counter, countOf(next, counter.id) + by)
      next = moved.story
      gmEvents.push(...moved.said)
    }
  }
  return done(live, next, rest.label, gmEvents)
}

const canRest = (engine: FightRules, c: AloneCharacter, rest: RestRule) => [rest.action, ...rest.needs ?? []].every(a => canAlone(engine, c, a))

/** What changed in a character's values, by the GameSet's labels: "Grit 4 to 12, Supply die d8 to d6". */
export function changesText(props: LiveProp[], before: Record<string, LiveValue>, after: Record<string, LiveValue>): string {
  const say = (p: LiveProp, v: LiveValue | undefined) => (Array.isArray(v) ? String(v.length) : p.options.find(o => o.id === v)?.label ?? String(v ?? 0))
  return props.flatMap(p => {
    if (JSON.stringify(before[p.id]) === JSON.stringify(after[p.id])) return []
    if (p.type === 'flag') return [`${after[p.id] ? 'now' : 'no longer'} ${p.label}`]
    if (p.type === 'set' || p.type === 'tokens') return [`${p.label} changed`]
    return [`${p.label} ${say(p, before[p.id])} to ${say(p, after[p.id])}`]
  }).join(', ')
}

// --- What each member sees ---

export interface RestSeat {
  characterId: string
  done: boolean
  /** This member may take it now, for that character. */
  can: boolean
  /** Asked of this member before the rest is taken. */
  ask?: { label: string; options?: string[]; min?: number; max?: number }
}

/**
 * The story as this member may see it, built field by field. A player gets the rest on offer, their own rolls and who
 * fights beside whom: never a counter, an attitude that isn't revealed (see `peopleAttitude`), or that either exists.
 */
export function storyView(ctx: {
  gameSet: string; state: LiveState; characters: StoryCharacter[]; me: string; gm: boolean
  /** Whether rests and rolls can be taken now. */
  open: boolean
  /** Read for the GM alone. */
  adventure: StoryAdventure | null
}) {
  const { gameSet, state, characters, gm } = ctx
  const story = state.story ?? {}
  const rules = adventureRulesOf(gameSet)
  const engine = fightRulesOf(gameSet)
  const between = ctx.open && !state.fight && engine ? engine : undefined
  const here = (id: string) => characters.some(c => c.characterId === id)
  const theirs = characters.filter(c => gm || c.memberId === ctx.me)
  const inPlay = (c: StoryCharacter) => !leftPlay(state.characters[c.characterId].values, gameSet)
  const about = (c: StoryCharacter) => aloneOf(c, state.characters[c.characterId], gameSet)
  const offered = story.rest
  const rest = offered && rules?.rests?.find(r => r.id === offered.id)

  const seat = (c: StoryCharacter): RestSeat => {
    const done = offered!.done.includes(c.characterId)
    const can = !done && theirs.includes(c) && inPlay(c) && canRest(between!, about(c), rest!)
    const so = offered!.asked?.[c.characterId]
    const q = can && so ? asking(between!, about(c), rest!, so, gameSet) : undefined
    return { characterId: c.characterId, done, can, ...(q ? { ask: q } : {}) }
  }

  const rolls = !between ? [] : (rules?.rolls ?? []).flatMap(r => theirs.filter(c => inPlay(c) && canAlone(between, about(c), r.action))
    .map(c => ({ characterId: c.characterId, action: r.action, label: r.label, ...(r.help ? { help: r.help } : {}) })))
  const allies = (story.allies ?? []).filter(a => here(a.characterId))
    .map(a => ({ name: a.name, characterId: a.characterId, fights: fights(engine, a) }))
  const { attitudes } = rules ?? {}
  const cast = ctx.adventure
  return {
    ...(between && offered && rest ? { rest: { n: offered.n, label: rest.label, ...(rest.help ? { help: rest.help } : {}), seats: characters.map(seat) } } : {}),
    ...(rolls.length ? { rolls } : {}),
    ...(allies.length ? { allies } : {}),
    ...(gm && cast && attitudes ? {
      cast: CAST_LISTS.flatMap(list => cast[list].map(x => {
        const ref = { list, id: x.id }
        const at = attitudeOf(attitudes, story, ref, cast)
        return {
          list, id: x.id, name: x.name, attitude: at.id, shown: at.shown, willing: willing(attitudes, at.id), fights: fights(engine, ref),
          with: (story.allies ?? []).filter(a => a.list === list && a.id === x.id && here(a.characterId)).map(a => a.characterId),
        }
      })),
    } : {}),
    ...(gm && cast?.counters?.length ? {
      counters: cast.counters.map(c => {
        const value = countOf(story, c.id)
        return { id: c.id, label: c.label, value, max: c.max, notes: c.notes.filter(n => n.at <= value).map(n => ({ at: n.at, text: n.text })) }
      }),
    } : {}),
  }
}

/** The question a rest stopped at, or undefined when it no longer stands: the character changed since. */
function asking(engine: FightRules, c: AloneCharacter, rest: RestRule, so: Asked, gameSet: string): RestSeat['ask'] | undefined {
  try {
    const out = actAlone(engine, c, rest, liveShapes(gameSet), () => 0, so)
    if (!('ask' in out)) return undefined
    const q = out.ask
    return { label: rest.asks?.[q.as] ?? q.as, ...(q.kind === 'option' ? { options: q.options } : { min: q.min, max: q.max }) }
  } catch (e) {
    if (e instanceof RuleError) return undefined
    throw e
  }
}

/** How an NPC in the scene feels, for a member who may know: the GM, or everyone once it is revealed. */
export function peopleAttitude(gameSet: string, state: LiveState, npcId: string, cast: Cast, gm: boolean): string | undefined {
  const rules = adventureRulesOf(gameSet)?.attitudes
  if (!rules) return undefined
  const at = attitudeOf(rules, state.story ?? {}, { list: 'npcs', id: npcId }, cast)
  return gm || at.shown ? at.label : undefined
}

export type StoryView = ReturnType<typeof storyView>
/** A story change as the page sends it. `parseStory` checks it. */
export type CastRequest = CastRef & ({ attitude: string } | { shown: boolean } | { ally: { characterId: string; on: boolean } })
