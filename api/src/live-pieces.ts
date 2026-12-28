// Tokens on a Game's stage map (VTTER-112): who may move, show and mark them, and what each member is sent. Pure. Where
// they start, how far they move and what a GameSet calls things come from app/src/engine/pieces.ts, which the app shares.
import mapData from '../../data/map.json'
import { isHex } from '../../app/src/engine/hex.ts'
import { libraryOf } from '../../app/src/engine/library.ts'
import { objectLabel, typeDef } from '../../app/src/engine/mapModel.ts'
import {
  addableTypes, canMove, closedHexes, concealed, firstHex, freeHex, nextNumber, numbered, fillsHex, obstacles, outMark, pieceRulesOf, placeNear, startHex, tokenEntities,
  type PieceMap, type PieceRules,
} from '../../app/src/engine/pieces.ts'
import type { Wall } from '../../app/src/engine/walls.ts'
import type { CastRef } from './cast.ts'
import type { LiveChangeRequest, PiecesRequest, Place } from './live.ts'
import { findSheetDefinition, sheetNumber } from './sheet-definition.ts'
import { fail, type CharacterSheet } from './sheet.ts'

/** A character at the table, as far as tokens care. */
export interface PieceCharacter { characterId: string; memberId: string; sheet: CharacterSheet }

/** The adventure's foes and NPCs, for the names Entities point at. */
export type Cast = { enemies: { id: string; name: string }[]; npcs: { id: string; name?: string }[] }

export interface Piece {
  id: string
  kind: 'character' | 'entity'
  name: string
  at: number | null
  /** Characters only: how far one Move goes. */
  speed?: number
  /** Its Move passes through foes for now (VTTER-359). */
  passes?: true
  memberId?: string
  /** Entities only: shown to players. */
  shown: boolean
  /** GM-only or Hidden on the map, so it can't be shown. */
  concealed: boolean
  /** Entities only: the colour its type names (hostile, other). */
  tone?: string
  /** Entities only: who in the adventure it is, for its portrait (VTTER-224). Never sent: the id can give it away. */
  cast?: CastRef
  flags: string[]
  links: Record<string, string>
}

/** One of the map's own tokens, taken off this Game's stage (VTTER-305). */
export interface RemovedPiece { id: string; name: string; concealed: boolean }

/** How far a character moves, from its sheet, or 0 if the sheet can't say. */
export function speedOf(rules: PieceRules, sheet: CharacterSheet, gameSet: string): number {
  const def = findSheetDefinition(gameSet)
  const formula = def?.derived[rules.speed]
  return def && formula ? sheetNumber(def, formula, sheet as unknown as Record<string, unknown>) ?? 0 : 0
}

/** A foe's name: the adventure's own, else the GameSet's ready-made one of that id (VTTER-305). */
const foeName = (gameSet: string, cast: Cast | null, id: string): string | undefined =>
  cast?.enemies.find(e => e.id === id)?.name ?? libraryOf(gameSet)?.enemies.entries.find(e => e.id === id)?.name

/** The tokens the GM added to a map, in the order they came. */
const addedTo = (places: Record<string, Place>) =>
  Object.entries(places).flatMap(([id, p]) => (p.add ? [{ token: id, ...p.add }] : [])).sort((a, b) => a.n - b.n)

/** The tokens on the map: the characters at the table, the map's Entities that can fight and what the GM added, but none taken off (VTTER-305). */
export function allPieces(
  rules: PieceRules, map: PieceMap, places: Record<string, Place>, characters: PieceCharacter[], cast: Cast | null, gameSet: string,
): Piece[] {
  return mapPieces(rules, map, places, characters, cast, gameSet).pieces
}

/** The same, and the map's own tokens the GM took off: what they are called, for the GM to put one back. */
export function mapPieces(
  rules: PieceRules, map: PieceMap, places: Record<string, Place>, characters: PieceCharacter[], cast: Cast | null, gameSet: string,
  /** The map as it was saved, when something hidden on it was found since (VTTER-209). */
  saved: PieceMap = map,
): { pieces: Piece[]; removed: RemovedPiece[] } {
  const cells = map.width * map.height
  const at = (p: Place | undefined, start: number | null) => (p?.at !== undefined && isHex(map, p.at) && p.at < cells ? p.at : start)
  const known = new Set(rules.marks.map(m => m.id))
  const marks = (p: Place | undefined) => ({
    flags: (p?.flags ?? []).filter(f => known.has(f)),
    links: Object.fromEntries(Object.entries(p?.links ?? {}).filter(([m]) => known.has(m))),
  })
  const closed = closedHexes(rules, map)
  const start = startHex(map, closed)
  const out: Piece[] = characters.map(c => {
    const id = `c:${c.characterId}`
    return {
      id, kind: 'character', name: c.sheet.name, at: at(places[id], start), speed: speedOf(rules, c.sheet, gameSet),
      memberId: c.memberId, shown: true, concealed: false, ...marks(places[id]),
    }
  })
  const entities = tokenEntities(map)
  const hidden = entities.map(o => concealed(map, o))
  const refOf = (o: typeof entities[number]) => {
    const field = typeDef(o.type, map.gameSet)?.ref?.field
    return { ref: field ? o.ref?.[field] : undefined, list: field ? rules.names[field] : undefined }
  }
  // An author types who a token is, by id or by name.
  const castRef = (o: typeof entities[number]): CastRef | undefined => {
    const { ref, list } = refOf(o)
    if (!ref || !list || !cast) return undefined
    const name = ref.trim().toLowerCase()
    const found = cast[list].find(x => x.id === ref) ?? cast[list].find(x => x.name?.trim().toLowerCase() === name)
    return found && { list, id: found.id }
  }
  const plain = entities.map(o => {
    const { ref, list: from } = refOf(o)
    const list = from && cast ? cast[from] : undefined
    return o.name || list?.find(x => x.id === ref)?.name || objectLabel(o, map.gameSet)
  })
  // Twins are numbered among those that can be shown, so a concealed one leaves no gap for a player to notice.
  // One that could be shown only since something was found comes after the rest, so theirs stay the same.
  const late = saved === map ? hidden : tokenEntities(saved).map(o => concealed(saved, o))
  const order = plain.map((_, i) => i).filter(i => !hidden[i]).sort((a, b) => Number(late[a]) - Number(late[b]) || a - b)
  const open = numbered(order.map(i => plain[i]))
  // One taken off still counts, so the others keep their names.
  const names = plain.map((n, i) => (hidden[i] ? n : open[order.indexOf(i)]))
  const removed: RemovedPiece[] = []
  entities.forEach((o, i) => {
    const id = `e:${o.id}`
    if (places[id]?.off) {
      removed.push({ id, name: names[i], concealed: hidden[i] })
      return
    }
    const who = castRef(o)
    out.push({
      id, kind: 'entity', tone: typeDef(o.type, map.gameSet)?.color, name: names[i], at: at(places[id], firstHex(o)),
      shown: !hidden[i] && places[id]?.shown === true, concealed: hidden[i], ...(who ? { cast: who } : {}), ...marks(places[id]),
    })
  })
  const used = new Set(names.filter((_, i) => !hidden[i]))
  for (const { token: id, ...a } of addedTo(places)) {
    const type = typeDef(a.type, map.gameSet)
    const base = foeName(gameSet, cast, a.id) ?? type?.label ?? 'Token'
    // Its number was free when it was added. The map may have gained a twin since.
    let name = a.num ? `${base} ${a.num}` : base
    if (used.has(name)) name = `${base} ${nextNumber(used, base)}`
    used.add(name)
    out.push({
      id, kind: 'entity', tone: type?.color, name, at: at(places[id], null), shown: places[id].shown === true, concealed: false,
      cast: { list: 'enemies', id: a.id }, ...marks(places[id]),
    })
  }
  return { pieces: rules.occupancy.shared ? out : apart(rules, map, places, out, closed), removed }
}

/**
 * Where tokens can't share, one that hasn't moved yet stands on the nearest free hex to where it starts: a party spreads
 * out around the Start, never onto a hex `closed` to players. Tokens already placed keep their hexes.
 */
function apart(rules: PieceRules, map: PieceMap, places: Record<string, Place>, pieces: Piece[], closed: ReadonlySet<number>): Piece[] {
  const taken = new Set(pieces.filter(p => p.at !== null && places[p.id]?.at === p.at && fillsHex(rules, p)).map(p => p.at!))
  return pieces.map(p => {
    if (p.at === null || places[p.id]?.at === p.at || !fillsHex(rules, p)) return p
    const at = freeHex(map, p.at, taken, p.kind === 'character' ? closed : undefined)
    if (at !== null) taken.add(at)
    return { ...p, at }
  })
}

/**
 * What one member is sent, built field by field. A player gets no Entity that isn't shown, nor a link to one, and never
 * another member's id: only whether a token is theirs to move.
 */
export function piecesView(
  pieces: Piece[], gm: boolean, userId: string, open = true, tags: Record<string, string[]> = {},
  /** Whether a player's own token may move now, such as only on their turn in a fight (VTTER-307). */
  mayMove: (piece: string) => boolean = () => true,
) {
  const sent = gm ? pieces : pieces.filter(p => p.shown)
  const ids = new Set(sent.map(p => p.id))
  return sent.map(p => ({
    id: p.id,
    kind: p.kind,
    name: p.name,
    at: p.at,
    ...(p.speed === undefined ? {} : { speed: p.speed }),
    ...(p.passes ? { passes: true as const } : {}),
    ...(p.tone ? { tone: p.tone } : {}),
    mine: p.memberId === userId,
    canMove: open && (gm || (p.memberId === userId && mayMove(p.id))),
    ...(gm && p.kind === 'entity' ? { shown: p.shown, concealed: p.concealed } : {}),
    flags: [...p.flags],
    // What the adventure says of a character now (VTTER-231): never of an Entity.
    ...(p.kind === 'character' && tags[p.id] ? { tags: [...tags[p.id]] } : {}),
    links: Object.fromEntries(Object.entries(p.links).filter(([, to]) => ids.has(to))),
  }))
}

export type PieceView = ReturnType<typeof piecesView>[number]
export type PieceChange = Extract<LiveChangeRequest, { kind: 'move' | 'show' | 'mark' }>

/** Refusals a route turns into a 403. */
export class NotYours extends Error {}

/**
 * The places with everyone's hex written down, so nobody who hasn't moved yet drifts into one that is let go, and one who
 * is out stays where it fell.
 */
export function settled(places: Record<string, Place>, pieces: Pick<Piece, 'id' | 'at'>[]): Record<string, Place> {
  const next = { ...places }
  for (const p of pieces) if (p.at !== null && next[p.id]?.at === undefined) next[p.id] = { ...next[p.id], at: p.at }
  return next
}

/** A token's flags with one set or cleared. */
export const withFlag = (flags: string[] | undefined, flag: string, on: boolean) => [...(flags ?? []).filter(f => f !== flag), ...(on ? [flag] : [])]

/**
 * The places after a change, or an error. The GM moves any token to any hex. A player moves only their own character,
 * one Move within their Speed, over ground they may enter. Only the GM shows and marks.
 */
export function applyPieceChange(
  rules: PieceRules, map: PieceMap, places: Record<string, Place>, pieces: Piece[], change: PieceChange, gm: boolean, userId: string,
  /** Walls raised on it (VTTER-372). They hold back players, never the GM. */
  walls: readonly Wall[] = [],
): Record<string, Place> {
  const next = { ...places }
  const find = (id: string) => pieces.find(p => p.id === id) ?? fail('That token is not on this map')
  const set = (id: string, patch: Partial<Place>) => { next[id] = { ...next[id], ...patch } }
  if (change.kind === 'move') {
    // The same refusal for a token that isn't theirs and one that doesn't exist, so a guess learns nothing.
    const piece = pieces.find(p => p.id === change.piece)
    if (!gm && piece?.memberId !== userId) throw new NotYours('You can only move your own character')
    const p = find(change.piece)
    const around = obstacles(rules, pieces, p, gm ? [] : walls)
    if (!isHex(map, change.to) || change.to >= map.width * map.height) fail('That is off the map')
    // A player is only told who is there if they can see them: a hidden token reads like any other blocked way.
    if (around.taken.has(change.to) && change.to !== p.at && (gm || pieces.some(o => o.at === change.to && o.shown))) {
      fail('Someone is already in that hex')
    }
    if (!gm) {
      if (p.at === null) fail('The Game Master places your token first')
      if (!canMove(rules, map, p.at as number, change.to, p.speed ?? 0, around)) fail(`That is farther than one Move (Speed ${p.speed ?? 0}), or the way is blocked`)
    }
    set(p.id, { at: change.to })
    return settled(next, pieces)
  }
  if (!gm) throw new NotYours('Only the Game Master does that')
  if (change.kind === 'show') {
    for (const id of change.pieces) {
      const p = find(id)
      if (p.kind !== 'entity') fail('A character is always shown')
      if (change.shown && p.concealed) fail(`${p.name} is GM-only or Hidden on the map, so it can't be shown`)
      set(id, { shown: change.shown })
    }
    return next
  }
  const mark = rules.marks.find(m => m.id === change.mark) ?? fail('That game has no such mark')
  const piece = find(change.piece)
  if (mark.type === 'flag') {
    if (typeof change.value !== 'boolean') fail('mark.value must be true or false')
    set(piece.id, { flags: withFlag(piece.flags, mark.id, change.value as boolean) })
    // One that is out may leave its hex free.
    return mark.out ? settled(next, pieces) : next
  }
  if (change.value !== null && (typeof change.value !== 'string' || change.value === piece.id)) fail('mark.value must be another token, or null')
  const other = typeof change.value === 'string' ? find(change.value) : null
  // A link joins two: whatever either was joined to before is let go.
  const unlink = (id: string) => {
    const { [mark.id]: partner, ...rest } = next[id]?.links ?? {}
    if (partner === undefined) return
    set(id, { links: rest })
    if (next[partner]?.links?.[mark.id] === id) unlink(partner)
  }
  unlink(piece.id)
  if (other) {
    unlink(other.id)
    set(piece.id, { links: { ...next[piece.id]?.links, [mark.id]: other.id } })
    set(other.id, { links: { ...next[other.id]?.links, [mark.id]: piece.id } })
  }
  return next
}

/** How many tokens the GM has added in this Game, on all its maps. */
export const addedCount = (all: Record<string, Record<string, Place>> | undefined): number =>
  Object.values(all ?? {}).reduce((n, places) => n + Object.values(places).filter(p => p.add).length, 0)

/** How many more the GM may add: a product limit, so the live item stays within its size. */
export const roomToAdd = (all: Record<string, Record<string, Place>> | undefined): number => Math.max(0, mapData.limits.addedTokens - addedCount(all))

/** What changing who is on the map needs to know of it. */
export interface PiecesContext {
  rules: PieceRules
  map: PieceMap
  gameSet: string
  places: Record<string, Place>
  pieces: Piece[]
  removed: RemovedPiece[]
  cast: Cast | null
  /** How many more may be added. */
  spare: number
  /** Eight random hex digits, so a token's id says nothing about how many others there are. */
  newId: () => string
}

/**
 * The places after the GM adds, takes off or puts back enemies, or puts all of them back as the map was saved (VTTER-305),
 * and which tokens left. The map is never written to. A new or restored token is hidden until the GM shows it.
 */
export function applyPiecesRequest(req: PiecesRequest, ctx: PiecesContext): { places: Record<string, Place>; gone: string[] } {
  const { rules, map, pieces } = ctx
  // Everyone's hex is written down first, so nobody drifts as others come and go.
  let next = settled(ctx.places, pieces)
  const taken = new Set(pieces.filter(p => p.at !== null && fillsHex(rules, p)).map(p => p.at!))
  const put = (at: number): number => {
    const hex = placeNear(map, at, taken, closedHexes(rules, map)) ?? (fail('There is no free hex left on this map') as never)
    // Those who come together spread out, even where tokens may share.
    taken.add(hex)
    return hex
  }
  if (req.do === 'add') {
    if (!addableTypes(rules, ctx.gameSet).some(t => t.id === req.type)) fail("That kind of token can't be added to this map")
    const base = foeName(ctx.gameSet, ctx.cast, req.id) ?? (fail(`"${req.id}" isn't one of this adventure's foes or this game's`) as never)
    if (!isHex(map, req.at) || req.at >= map.width * map.height) fail('That is off the map')
    if (req.count > ctx.spare) fail(ctx.spare ? `Only ${ctx.spare} more can be added in this Game` : 'No more can be added in this Game. Take some off first.')
    // A concealed one counts for nothing: a gap in the numbers would tell a player of it.
    const from = nextNumber([...pieces, ...ctx.removed].filter(p => !p.concealed).map(p => p.name), base)
    const order = Math.max(0, ...addedTo(next).map(a => a.n))
    for (let i = 0; i < req.count; i++) {
      let id = `a:${ctx.newId()}`
      while (next[id]) id = `a:${ctx.newId()}`
      const num = req.count === 1 && from === 1 ? 0 : from + i
      next[id] = { at: put(req.at), add: { type: req.type, id: req.id, n: order + i + 1, num } }
    }
    return { places: next, gone: [] }
  }
  if (req.do === 'restore') {
    for (const id of req.pieces) {
      if (!ctx.removed.some(r => r.id === id)) fail("That token isn't one taken off this map")
      const start = tokenEntities(map).find(o => `e:${o.id}` === id)
      next[id] = { at: put(next[id].at ?? (start && firstHex(start)) ?? 0) }
    }
    return { places: next, gone: [] }
  }
  if (req.do === 'remove') {
    const piece = pieces.find(p => p.id === req.piece) ?? (fail('That token is not on this map') as never)
    if (piece.kind === 'character') fail("A character can't be taken off the map")
    const { add } = next[piece.id] ?? {}
    next = unlinked(next, new Set([piece.id]))
    if (add) delete next[piece.id]
    else next[piece.id] = { ...(piece.at === null ? {} : { at: piece.at }), off: true }
    return { places: next, gone: [piece.id] }
  }
  // As the map was saved: nothing is kept of any Entity, and the characters stay where they are.
  const others = Object.keys(next).filter(id => !id.startsWith('c:'))
  next = unlinked(next, new Set(others))
  for (const id of others) delete next[id]
  return { places: next, gone: pieces.filter(p => ctx.places[p.id]?.add).map(p => p.id) }
}

/** The places with every link to one of these tokens let go. */
function unlinked(places: Record<string, Place>, ids: ReadonlySet<string>): Record<string, Place> {
  return Object.fromEntries(Object.entries(places).map(([id, p]) => {
    if (!p.links || !Object.values(p.links).some(to => ids.has(to))) return [id, p]
    return [id, { ...p, links: Object.fromEntries(Object.entries(p.links).filter(([, to]) => !ids.has(to))) }]
  }))
}

export { outMark, pieceRulesOf }
