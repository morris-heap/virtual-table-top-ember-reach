// Which token on the stage map each fighter of a fight is (VTTER-262), and which tokens show that theirs is out (VTTER-306).
// Pure, and general: it goes by who a fighter is and who a token is, never by a game's own words. A character is always its
// own token, so only the others are kept, with the fight and by map. The GM picks the foes' tokens as a fight starts from
// the map; where nobody picked, they are joined here.
import { type CastRef, refKey } from './cast.ts'
import type { Piece } from './live-pieces.ts'

/** A fighter who isn't a character at the table: a foe, or an ally from the adventure. */
export interface CastFighter {
  id: string
  name: string
  who: CastRef
  /** Out of play: the token that shows it stays the same one, and it never takes another. */
  out?: boolean
  /** The GM picked the tokens on this map: it keeps the one it has, or has none. */
  picked?: boolean
}

/**
 * Joins each fighter to a token of the same NPC or foe. One already joined to a token the table can see keeps it, and so
 * does one that is out or was picked. The rest take a free one that isn't marked as out: one the table can see first, then
 * the one they had, then one of the same name, then in the map's order.
 */
export function joinTokens(
  fighters: CastFighter[], pieces: (Pick<Piece, 'id' | 'name' | 'shown' | 'cast'> & { out?: boolean })[], had: Record<string, string> = {},
): Record<string, string> {
  const byId = new Map(pieces.map(p => [p.id, p]))
  const keeps = (f: CastFighter) => {
    const piece = byId.get(had[f.id] ?? '')
    return piece !== undefined && (piece.shown || f.out === true || f.picked === true)
  }
  const out = Object.fromEntries(fighters.filter(keeps).map(f => [f.id, had[f.id]]))
  const taken = new Set(Object.values(out))
  for (const f of fighters) {
    if (out[f.id] || f.out || f.picked) continue
    const score = (p: typeof pieces[number]) => (p.shown ? 4 : 0) + (p.id === had[f.id] ? 2 : 0) + (p.name === f.name ? 1 : 0)
    const free = pieces.filter(p => p.cast && refKey(p.cast) === refKey(f.who) && !taken.has(p.id) && (!p.out || p.id === had[f.id]))
    // The sort keeps the map's order between equals.
    const [best] = free.sort((a, b) => score(b) - score(a))
    if (!best) continue
    out[f.id] = best.id
    taken.add(best.id)
  }
  return out
}

/** The joins one member may know, the characters' among them: a player never learns that a fighter has a token the GM hasn't shown. */
export function tokensFor(joins: Record<string, string>, characterIds: string[], pieces: Pick<Piece, 'id' | 'shown'>[], gm: boolean): Record<string, string> {
  const seen = new Set(pieces.filter(p => gm || p.shown).map(p => p.id))
  const all = { ...joins, ...Object.fromEntries(characterIds.map(id => [id, `c:${id}`])) }
  return Object.fromEntries(Object.entries(all).filter(([, token]) => seen.has(token)))
}
