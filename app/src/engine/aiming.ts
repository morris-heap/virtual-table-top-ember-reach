// Picking who an action is aimed at, on the map or from the list (VTTER-240). Pure: it reads the fight as this member is sent
// it, so it only knows the tokens they can see. What it says is a preview: the API works out the same thing and decides.
import { distance, neighbours } from './hex.ts'
import { covered, disc, type Field, needsHex, ray, turns, within } from './reach.ts'
import type { ActionView, FightView } from './gameset/fight.ts'
import { bandName, type RangeBand } from './pieceRules.ts'

/** The field a page can see: the fighters' hexes, from the fight's tokens and where each token is. Null with no map to aim on. */
export function fieldOf(view: Pick<FightView, 'grid' | 'tokens'>, pieces: readonly { id: string; at: number | null }[], ranges: RangeBand[]): Field | null {
  if (!view.grid) return null
  const hexes = new Map(pieces.map(p => [p.id, p.at]))
  const at = Object.entries(view.tokens ?? {}).flatMap(([id, token]) => {
    const hex = hexes.get(token)
    return hex === null || hex === undefined ? [] : [[id, hex] as const]
  })
  return { grid: view.grid, ranges, at: Object.fromEntries(at) }
}

/** An area as it is placed now: the hexes it covers and who stands in them, or why it can't go there. */
export type Placed = { cells: number[]; caught: string[] } | { why: string }

/** What an action's area covers with this hex picked, or null while it still needs one. */
export function placed(field: Field, action: ActionView, hex: number | null, towards?: number): Placed | null {
  const from = field.at[action.entity]
  if (!action.area || from === undefined || (needsHex(action.area) && hex === null)) return null
  const reach = field.ranges.find(b => b.id === action.area!.reach)
  const area = covered(field, { shape: action.area, ...(reach ? { reach } : {}) }, from, hex ?? undefined, towards)
  return 'why' in area ? area : { cells: area.cells, caught: within(field.at, area.cells, action.targets ?? []) }
}

/**
 * Where an area is shown before anyone has placed it, so its hexes are there to see at once: on the nearest one it may be aimed at that it
 * can reach, or else beside whoever acts, or on them. Null for one that needs no hex, or with nowhere to measure from.
 */
export function firstPlace(field: Field, action: ActionView): number | null {
  const from = field.at[action.entity]
  if (!action.area || !needsHex(action.area) || from === undefined) return null
  const max = field.ranges.find(b => b.id === action.area!.reach)?.max ?? Infinity
  const away = (hex: number) => distance(field.grid, from, hex)
  const near = (action.targets ?? []).flatMap(t => field.at[t] ?? []).filter(hex => hex !== from && away(hex) <= max).sort((a, b) => away(a) - away(b))
  if (action.area.kind === 'strip') {
    // Beside whoever raises it, where nobody they can see stands.
    const beside = neighbours(field.grid, from)
    const held = new Set(Object.values(field.at))
    return beside.find(hex => !held.has(hex)) ?? beside[0] ?? null
  }
  return near[0] ?? (turns(action.area) ? neighbours(field.grid, from)[0] ?? null : from)
}

/** The way a wall runs until someone turns it: across the way from whoever raises it to where it starts, or on from there at the map's edge. */
export function acrossFrom(field: Field, action: ActionView, start: number): number | undefined {
  const from = field.at[action.entity]
  const next = neighbours(field.grid, start)
  return next.find(hex => from !== undefined && distance(field.grid, from, hex) === distance(field.grid, from, start)) ?? next[0]
}

/** The next way round for a wall: the neighbour of its first hex after the one it runs through. */
export function turnedFrom(field: Pick<Field, 'grid'>, start: number, towards: number): number {
  const [first] = ray(field.grid, start, towards, 1)
  const ways = neighbours(field.grid, start)
  return ways[(ways.indexOf(first!) + 1) % ways.length]!
}

/** The hexes an action reaches from where its user stands, or none when the app can't tell how far. */
export function reached(field: Field, action: ActionView): number[] {
  const from = field.at[action.entity]
  const reach = field.ranges.find(b => (action.area ? b.id === action.area.reach : bandName(b) === action.rangeName))
  return from === undefined || !reach ? [] : disc(field.grid, from, reach.max)
}

/** What whoever is acting could do to a fighter: each action it may be aimed at with, and those it is out of range of, with why. */
export function against(view: Pick<FightView, 'active' | 'can'>, target: string): { action: ActionView; why?: string }[] {
  if (target === view.active) return []
  return view.can.actions.filter(a => a.entity === view.active && (!a.anyTime || a.now)).flatMap(action => {
    const why = action.far?.find(f => f.id === target)?.why
    return why !== undefined ? [{ action, why }] : action.targets?.includes(target) ? [{ action }] : []
  })
}

/** How the map marks a token while an action is aimed: it can be picked, is picked, is out of range, or the app can't tell. */
export type Mark = 'in' | 'picked' | 'far' | 'unknown'

/** By token, how each of the action's targets stands. */
export function marks(view: Pick<FightView, 'tokens'>, action: ActionView, picked: readonly string[]): Record<string, Mark> {
  const out: Record<string, Mark> = {}
  const mark = (id: string, how: Mark) => { const token = view.tokens?.[id]; if (token !== undefined) out[token] = how }
  for (const id of action.targets ?? []) {
    // Nobody is marked for an area until it catches them.
    if (picked.includes(id)) mark(id, 'picked')
    else if (!action.area) mark(id, action.unsure?.includes(id) || action.rangeName === null ? 'unknown' : 'in')
  }
  for (const { id } of action.far ?? []) mark(id, 'far')
  return out
}

/** The tokens the last action goes between, whoever acted first, for the line everyone sees. None while either end isn't shown to this member. */
export function aimedTokens(view: Pick<FightView, 'aimed' | 'tokens'>): string[] {
  const { aimed, tokens = {} } = view
  const from = aimed && tokens[aimed.entity]
  const to = (aimed?.targets ?? []).flatMap(t => tokens[t] ?? [])
  return from !== undefined && to.length ? [from, ...to] : []
}
