// Doors at a Game's table (VTTER-209): who may open, shut, unlock or find one, and what each member is sent of them. The rules
// a GameSet has for it are its own: which things open, what a lock asks for (map.json), what trying one takes (combat.json).
// Pure, with an injected RNG. What a Game remembers of a door is laid over the map by app/src/engine/doors.ts.
import { besideDoor, lockTest, openDoor, opens, playedMap, withDoors, type DoorState, type DoorStates } from '../../app/src/engine/doors.ts'
import { isLocked, isSecret, objectLabel, startsOpen, type MapObject } from '../../app/src/engine/mapModel.ts'
import { concealed, type PieceMap, type PieceRules } from '../../app/src/engine/pieces.ts'
import { doorTurn, takeUnlock } from './fight.ts'
import { NotYours, type Piece } from './live-pieces.ts'
import type { LiveState } from './live.ts'
import { fail, obj } from './sheet.ts'
import type { RollCard } from './table-log.ts'
import { runCheck, tableRules, type CalledCheck, type CheckCharacter } from './table-checks.ts'

const DO = ['open', 'shut', 'try', 'unlock', 'lock', 'reveal', 'hide'] as const
export type DoorDo = (typeof DO)[number]
export interface DoorRequest { id: string; do: DoorDo }
/** What a player may ask for. Whether they can is worked out from where their character stands. */
const PLAYERS: DoorDo[] = ['open', 'shut', 'try']

/** Reads a door change. Who asks, and for which character, comes only from the token. */
export function parseDoor(raw: unknown): DoorRequest {
  const d = obj(raw, 'openable')
  if (typeof d.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(d.id)) fail('openable.id must be an id from the map')
  if (!DO.includes(d.do as DoorDo)) fail(`openable.do must be one of: ${DO.join(', ')}`)
  return { id: d.id as string, do: d.do as DoorDo }
}

/** The map on the stage, as `stagePieces` gives it. */
export interface DoorStage {
  rules: PieceRules
  mapId: string
  /** The map in play, for the players' eyes. */
  map: PieceMap
  /** The same map as it was saved. */
  saved: PieceMap
  pieces: Piece[]
}

/** A door, or something hidden that the GM can show, as one member may see it. */
export interface DoorView {
  id: string
  label: string
  /** Whether it stands open and is locked. Absent on what doesn't open, such as a hidden room. */
  open?: boolean
  barred?: boolean
  /** GM only: the players don't know of it. */
  hidden?: true
  can: DoorDo[]
}

const tries = (checks: CalledCheck[] | undefined, mapId: string, id: string) =>
  (checks ?? []).filter(c => c.openable?.mapId === mapId && c.openable.id === id && c.seats.some(s => !s.result))

/** The checks without those still to be rolled on this door. */
const withoutTries = (checks: CalledCheck[] | undefined, mapId: string, id: string) => {
  const gone = tries(checks, mapId, id)
  return (checks ?? []).filter(c => !gone.includes(c))
}

/** Whether the app can ask for this lock's Test. */
function testOf(gameSet: string, o: MapObject) {
  const test = lockTest(o, gameSet)
  return test && tableRules(gameSet)?.names.attributes.includes(test.attribute) ? test : null
}

/** What the member's own character can do to a door where they stand, or why not. */
function byHand(on: DoorStage, gameSet: string, state: LiveState, owner: string, o: MapObject): { can: DoorDo[]; why: string } {
  const none = (why: string) => ({ can: [], why })
  const own = on.pieces.find(p => p.memberId === owner)
  if (!on.rules.doors) return none('Only the Game Master opens that')
  if (!own || own.at === null || !besideDoor(on.map, o, own.at, on.rules.doors.reach)) return none('Your character has to be beside it')
  const turn = doorTurn(gameSet, state, on.mapId, own.id)
  if (!turn.acts) return none('You can do that on your turn')
  if (startsOpen(o, gameSet)) return { can: ['shut'], why: '' }
  if (!isLocked(o, gameSet)) return { can: ['open'], why: '' }
  if (!testOf(gameSet, o)) return none('It is locked. The Game Master says how it opens.')
  if (tries(state.checks, on.mapId, o.id).some(c => c.seats.some(s => `c:${s.characterId}` === own.id))) return none('You are already trying it. Roll first.')
  return turn.unlocks ? { can: ['try'], why: 'It is locked' } : none('It is locked, and you have nothing left this turn to try it with')
}

/** The doors as this member may see them. A player is never sent one they haven't found, or that there is one. */
export function doorsView(on: DoorStage, gameSet: string, state: LiveState, owner: string, gm: boolean, open: boolean): DoorView[] {
  const byId = new Map(on.map.objects.map(o => [o.id, o]))
  const saved = new Map(on.saved.objects.map(o => [o.id, o]))
  return on.map.objects.flatMap((o): DoorView[] => {
    const door = opens(o, gameSet)
    const hidden = concealed(on.map, o, byId)
    // Something hidden that doesn't open is the GM's to show too: a secret room, a trap somebody spotted.
    const wasHidden = o.kind !== 'entity' && isSecret(saved.get(o.id)!, gameSet)
    if (!door && !(gm && wasHidden)) return []
    if (hidden && !gm) return []
    const isOpen = door && startsOpen(o, gameSet)
    const locked = door && isLocked(o, gameSet)
    const can = new Set<DoorDo>(open && door && !hidden ? byHand(on, gameSet, state, owner, o).can : [])
    if (gm && open) {
      if (door) can.add(isOpen ? 'shut' : 'open')
      if (locked) can.add('unlock')
      else if (door && isLocked(saved.get(o.id)!, gameSet)) can.add('lock')
      if (isSecret(o, gameSet)) can.add('reveal')
      else if (wasHidden) can.add('hide')
    }
    return [{ id: o.id, label: objectLabel(o, gameSet), ...(door ? { open: isOpen, barred: locked } : {}), ...(gm && hidden ? { hidden: true as const } : {}), can: [...can] }]
  })
}

export interface DoorOutcome {
  state: LiveState
  events: (string | RollCard)[]
  gmEvents: (string | RollCard)[]
  /** What everyone may read of it. Undefined when only the GM can tell that anything changed. */
  what?: string
}

const concealedNow = (map: PieceMap, id: string) => concealed(map, map.objects.find(x => x.id === id)!)
const foundOf = (states: DoorStates) => Object.keys(states).filter(id => states[id].found).sort().join()

/** The state with this map's doors as they are now. What the players newly see, or no longer do, has their pages read the map again. */
function keep(state: LiveState, mapId: string, doors: DoorStates, n: number): LiveState {
  const before = state.doors?.[mapId] ?? {}
  return {
    ...state, doors: { ...state.doors, [mapId]: doors },
    ...(foundOf(before) !== foundOf(doors) && state.stage.mapId === mapId ? { stage: { ...state.stage, found: n } } : {}),
  }
}

/** Applies a door change. Throws a ValidationError, a NotYours or a FightError when it can't be done, and then nothing is. */
export function runDoor(req: DoorRequest, on: DoorStage, ctx: {
  gameSet: string
  /** The change this is. */
  n: number
  owner: string
  gm: boolean
  state: LiveState
  characters: CheckCharacter[]
  settings: Record<string, string>
  rng: () => number
}): DoorOutcome {
  const { gameSet, gm, state, owner } = ctx
  if (!gm && !PLAYERS.includes(req.do)) throw new NotYours('Only the Game Master does that')
  const { map, saved, mapId } = on
  const states = state.doors?.[mapId] ?? {}
  // A door nobody has found is refused in the same words as one that isn't there, so a guess learns nothing.
  const o = map.objects.find(x => x.id === req.id && x.kind !== 'entity' && (gm || !concealed(map, x))) ?? (fail("That isn't on this map") as never)
  const label = objectLabel(o, gameSet)
  const isDoor = opens(o, gameSet)
  if (!isDoor && req.do !== 'reveal' && req.do !== 'hide') fail(`${label} doesn't open`)
  const own = on.pieces.find(p => p.memberId === owner)
  const done = (doors: DoorStates, line: string, quiet = false): DoorOutcome => {
    const seen = !concealed(map, o) || !concealedNow(playedMap(saved, doors), o.id)
    const next = keep(state, mapId, doors, ctx.n)
    const left = req.do === 'open' || req.do === 'unlock' ? withoutTries(state.checks, mapId, o.id) : state.checks
    return { state: { ...next, ...(left ? { checks: left } : {}) }, events: seen && !quiet ? [line] : [], gmEvents: [], ...(seen ? { what: quiet ? 'The map changed' : line } : {}) }
  }
  const set = (patch: DoorState): DoorStates => ({ ...states, [o.id]: { ...states[o.id], ...patch } })

  if (!gm || req.do === 'try') {
    const { can, why } = byHand(on, gameSet, state, owner, o)
    // With nothing in the way, a door that is open or shut already says so below.
    if (!can.includes(req.do) && (why || req.do === 'try')) fail(why || `${label} isn't locked`)
  }
  const who = own?.name ?? 'The Game Master'
  switch (req.do) {
    case 'open':
      if (startsOpen(o, gameSet)) fail(`${label} is open already`)
      return done(openDoor(saved, states, o.id), `${who} opens ${label}`)
    case 'shut':
      if (!startsOpen(o, gameSet)) fail(`${label} is shut already`)
      return done(set({ open: false }), `${who} shuts ${label}`)
    case 'unlock':
      if (!isLocked(o, gameSet)) fail(`${label} isn't locked`)
      return done(set({ barred: false }), `${who} unlocks ${label}`)
    case 'lock':
      if (isLocked(o, gameSet) || !isLocked(saved.objects.find(x => x.id === o.id)!, gameSet)) fail(`${label} can't be locked`)
      return done(set({ open: false, barred: true }), `${who} locks ${label}`)
    case 'reveal':
      if (!isSecret(o, gameSet)) fail(`${label} isn't hidden`)
      return done(set({ found: true }), `Found: ${label}`)
    case 'hide': {
      if (!states[o.id]?.found) fail(`${label} can't be hidden`)
      const { found: _found, ...rest } = states[o.id]
      return done({ ...states, [o.id]: rest }, '', true)
    }
    case 'try': {
      const characterId = own!.id.slice(2)
      const test = testOf(gameSet, o)!
      const call = {
        label: `${on.rules.doors!.tryLock}: ${label}`.slice(0, 80), attribute: test.attribute, skill: test.skill, kind: 'single' as const, dc: test.dc,
        characterIds: [characterId], ups: 0, downs: 0,
      }
      const { checks } = runCheck({ do: 'call', call }, {
        gameSet, n: ctx.n, by: owner, gm: true, checks: state.checks ?? [], characters: ctx.characters,
        valuesOf: () => ({}), cast: null, act: () => {}, showTargets: false, rng: ctx.rng,
      })
      const paid = takeUnlock(state, mapId, own!.id, { gameSet, settings: ctx.settings, owner, gm, rng: ctx.rng })
      const what = `${who} tries the lock: ${label}`
      return {
        state: { ...(paid?.state ?? state), checks: checks.map(c => (c.n === ctx.n ? { ...c, openable: { mapId, id: o.id } } : c)) },
        events: [what, ...paid?.events ?? []], gmEvents: paid?.gmEvents ?? [], what,
      }
    }
  }
}

/** The state after a try at a lock was rolled (its check already in it): one that succeeded opens the door, and ends every other try at it. */
export function lockTried(check: CalledCheck, passed: boolean, state: LiveState, saved: PieceMap | null, n: number): { state: LiveState; events: string[] } {
  const { openable: door } = check
  const o = door && saved?.objects.find(x => x.id === door.id)
  if (!door || !saved || !o) return { state, events: [] }
  const label = objectLabel(o, saved.gameSet)
  const states = state.doors?.[door.mapId] ?? {}
  if (startsOpen(withDoors(saved, states).objects.find(x => x.id === o.id)!, saved.gameSet)) return { state, events: [] }
  if (!passed) return { state, events: [`${label} stays locked`] }
  return {
    state: { ...keep(state, door.mapId, openDoor(saved, states, o.id), n), checks: withoutTries(state.checks, door.mapId, o.id) },
    events: [`${label} is unlocked and open`],
  }
}

