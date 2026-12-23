// Tokens on a Game's stage map (VTTER-112): who may move, show and mark them, and what each member is sent. Pure. Where
// they start, how far they move and what a GameSet calls things come from app/src/engine/pieces.ts, which the app shares.
import { isHex } from '../../app/src/engine/hex.ts'
import { objectLabel, typeDef } from '../../app/src/engine/mapModel.ts'
import {
  canMove, closedHexes, concealed, firstHex, freeHex, numbered, fillsHex, obstacles, outMark, pieceRulesOf, startHex, tokenEntities, type PieceMap, type PieceRules,
} from '../../app/src/engine/pieces.ts'
import type { CastRef } from './cast.ts'
import type { LiveChangeRequest, Place } from './live.ts'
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

/** How far a character moves, from its sheet, or 0 if the sheet can't say. */
export function speedOf(rules: PieceRules, sheet: CharacterSheet, gameSet: string): number {
  const def = findSheetDefinition(gameSet)
  const formula = def?.derived[rules.speed]
  return def && formula ? sheetNumber(def, formula, sheet as unknown as Record<string, unknown>) ?? 0 : 0
}

/** Every token on the map: the characters at the table, then the map's Entities that can fight. */
export function allPieces(
  rules: PieceRules, map: PieceMap, places: Record<string, Place>, characters: PieceCharacter[], cast: Cast | null, gameSet: string,
): Piece[] {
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
  const open = numbered(plain.filter((_, i) => !hidden[i]))
  let next = 0
  const names = plain.map((n, i) => (hidden[i] ? n : open[next++]))
  entities.forEach((o, i) => {
    const id = `e:${o.id}`
    const who = castRef(o)
    out.push({
      id, kind: 'entity', tone: typeDef(o.type, map.gameSet)?.color, name: names[i], at: at(places[id], firstHex(o)),
      shown: !hidden[i] && places[id]?.shown === true, concealed: hidden[i], ...(who ? { cast: who } : {}), ...marks(places[id]),
    })
  })
  return rules.occupancy.shared ? out : apart(rules, map, places, out, closed)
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
export function piecesView(pieces: Piece[], gm: boolean, userId: string, open = true, tags: Record<string, string[]> = {}) {
  const sent = gm ? pieces : pieces.filter(p => p.shown)
  const ids = new Set(sent.map(p => p.id))
  return sent.map(p => ({
    id: p.id,
    kind: p.kind,
    name: p.name,
    at: p.at,
    ...(p.speed === undefined ? {} : { speed: p.speed }),
    ...(p.tone ? { tone: p.tone } : {}),
    mine: p.memberId === userId,
    canMove: open && (gm || p.memberId === userId),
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
): Record<string, Place> {
  const next = { ...places }
  const find = (id: string) => pieces.find(p => p.id === id) ?? fail('That token is not on this map')
  const set = (id: string, patch: Partial<Place>) => { next[id] = { ...next[id], ...patch } }
  if (change.kind === 'move') {
    // The same refusal for a token that isn't theirs and one that doesn't exist, so a guess learns nothing.
    const piece = pieces.find(p => p.id === change.piece)
    if (!gm && piece?.memberId !== userId) throw new NotYours('You can only move your own character')
    const p = find(change.piece)
    const around = obstacles(rules, pieces, p)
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

export { outMark, pieceRulesOf }
