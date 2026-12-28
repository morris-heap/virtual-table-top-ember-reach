// What a map means at one hex, and what it costs to move there (docs/map-model/properties.md,
// core rules §6.3). Pure. The map's GameSet says which properties exist, what they do and what moving costs.
//
// Properties at a hex are worked out in the catalog's order:
//   1. collect  every object at the hex, and every Enclosure above them on the `on` chain
//   2. inherit  an Enclosure's properties apply to everything inside it
//   3. shelter  an Enclosure with `shelter` stops weather from the layers above it
//   4. cover    the object an Entity stands on removes the properties it `covers` from what lies beneath
//   5. ground   only the top ground's material acts: a road over ice isn't icy (VTTER-127)
//   6. stack    each property combines with its own rule (max, top, each, sum)

import { difficultCost, gameSetOf, materialOf, type MapModifier } from './gameSets.ts'
import { edgeBetween, hexCount, neighbours, type Grid } from './hex.ts'
import {
  effectiveCovers, effectiveProps, materialIdOf, materialRole, onEdges, propertyDef, sourcedProps, typeDef,
  type MapDoc, type MapObject, type PropSource, type PropValue,
} from './mapModel.ts'
import { decodeRuns } from './runs.ts'

type MapLike = Pick<MapDoc, 'width' | 'height' | 'objects'> & Partial<Pick<MapDoc, 'gameSet'>>

/** One property's result at a hex, with the objects it came from. */
export interface Resolved {
  value: PropValue | PropValue[]
  sources: string[]
}

/** Lookups built once per objects array, so resolving every hex of a 100×100 map stays cheap. */
interface MapIndex {
  gameSet: string | undefined
  byId: Map<string, MapObject>
  atHex: MapObject[][]
  atEdge: Map<number, MapObject[]>
  chains: Map<string, MapObject[]>
  props: Map<string, { value: Record<string, PropValue>; from: Record<string, PropSource> }>
}

const INDEXES = new WeakMap<readonly MapObject[], MapIndex>()

function indexOf(map: MapLike): MapIndex {
  const cached = INDEXES.get(map.objects)
  if (cached && cached.gameSet === map.gameSet) return cached
  const n = hexCount({ width: map.width, height: map.height })
  const atHex: MapObject[][] = Array.from({ length: n }, () => [])
  const atEdge = new Map<number, MapObject[]>()
  for (const o of map.objects) {
    if (o.kind === 'entity') continue
    const edges = onEdges(o, map.gameSet)
    for (const i of decodeRuns(o.at)) {
      if (edges) {
        const list = atEdge.get(i) ?? []
        list.push(o)
        atEdge.set(i, list)
      } else if (i >= 0 && i < n) atHex[i].push(o)
    }
  }
  const index: MapIndex = { gameSet: map.gameSet, byId: new Map(map.objects.map(o => [o.id, o])), atHex, atEdge, chains: new Map(), props: new Map() }
  INDEXES.set(map.objects, index)
  return index
}

/** The `on` chain from an object up to the top, the object first. Stops at a loop. */
function chain(ix: MapIndex, id: string): MapObject[] {
  const hit = ix.chains.get(id)
  if (hit) return hit
  const out: MapObject[] = []
  const seen = new Set<string>()
  let cur = ix.byId.get(id)
  while (cur && !seen.has(cur.id)) {
    out.push(cur)
    seen.add(cur.id)
    cur = cur.on ? ix.byId.get(cur.on) : undefined
  }
  ix.chains.set(id, out)
  return out
}

function sourcedOf(ix: MapIndex, o: MapObject) {
  let p = ix.props.get(o.id)
  if (!p) {
    const sourced = sourcedProps(o, ix.gameSet)
    const value = effectiveProps(o, ix.gameSet)
    p = { value, from: Object.fromEntries(Object.keys(value).map(k => [k, sourced[k]?.from ?? 'type'])) }
    ix.props.set(o.id, p)
  }
  return p
}

const propsOf = (ix: MapIndex, o: MapObject) => sourcedOf(ix, o).value

/** Ground that can hide the material under it: a Surface, a fill Route or a hex Portal made of something solid. */
function solidGround(ix: MapIndex, o: MapObject): boolean {
  if (materialRole(o, ix.gameSet) !== 'ground') return false
  const id = materialIdOf(o, ix.gameSet)
  return id !== 'none' && !materialOf(gameSetOf(ix.gameSet), id)?.airy
}

/**
 * The ground whose material acts at a hex: the one an Entity was said to stand on, else the highest layer. On the same
 * layer a bridge or ford beats the rest, then the later object.
 */
function topGround(ix: MapIndex, here: MapObject[], standingOn?: string | null): MapObject | undefined {
  const ground = here.filter(o => solidGround(ix, o))
  const stood = ground.find(o => o.id === standingOn)
  if (stood) return stood
  const rank = (o: MapObject) => chain(ix, o.id).length * 2 + (effectiveCovers(o, ix.gameSet).length ? 1 : 0)
  return ground.reduce<MapObject | undefined>((best, o) => (!best || rank(o) >= rank(best) ? o : best), undefined)
}

/** The objects whose own location includes hex `i` (not edges, not Entities), in map order. */
export const objectsAtHex = (map: MapLike, i: number): MapObject[] => indexOf(map).atHex[i] ?? []

/** The objects lying on edge `e`. */
export const objectsAtEdge = (map: MapLike, e: number): MapObject[] => indexOf(map).atEdge.get(e) ?? []

/**
 * The default object an Entity stands on at a hex: the highest object there that covers something
 * (a bridge, a ford), else nothing. On a tie, the later object.
 */
function defaultStandingOn(ix: MapIndex, here: MapObject[]): string | null {
  let best: MapObject | null = null
  let bestDepth = -1
  for (const o of here) {
    if (!effectiveCovers(o, ix.gameSet).length) continue
    const d = chain(ix, o.id).length
    if (d >= bestDepth) { best = o; bestDepth = d }
  }
  return best?.id ?? null
}

/**
 * Every property at hex `i`, for an Entity standing on `standingOn`. Leave it out to stand on the
 * default (a bridge or ford, if one is there); pass the id of something else (the river) to be under it.
 */
export function resolveHex(map: MapLike, i: number, standingOn?: string | null): Record<string, Resolved> {
  const ix = indexOf(map)
  // 1. Collect, with each object's layer depth (its chain length) so `top` can pick the highest.
  const here = ix.atHex[i] ?? []
  const collected = new Map<string, { o: MapObject; depth: number }>()
  for (const o of here) {
    const c = chain(ix, o.id)
    collected.set(o.id, { o, depth: c.length })
    // 2. Inherit: Enclosures up the chain apply even where they don't list this hex themselves.
    c.slice(1).forEach((up, k) => {
      if (up.kind === 'enclosure' && !collected.has(up.id)) collected.set(up.id, { o: up, depth: c.length - 1 - k })
    })
  }
  const entries = [...collected.values()]

  // 3. Shelter: what a Shelter names, from anything above an Enclosure that contains this hex, is stopped.
  const def = (name: string) => propertyDef(name, ix.gameSet)
  const shelteredFrom = new Map<string, Set<string>>()
  for (const { o } of entries) {
    if (o.kind !== 'enclosure') continue
    for (const [name, value] of Object.entries(propsOf(ix, o))) {
      if (def(name)?.effect !== 'shelter' || typeof value !== 'string') continue
      for (const up of chain(ix, o.id).slice(1)) shelteredFrom.set(up.id, (shelteredFrom.get(up.id) ?? new Set()).add(value))
    }
  }

  // 4. Cover: the object stood on hides the listed properties of everything except itself and what sits on it.
  const standId = standingOn === undefined ? defaultStandingOn(ix, here) : standingOn
  const coverer = standId ? collected.get(standId)?.o : undefined
  const covered = new Set(coverer ? effectiveCovers(coverer, ix.gameSet) : [])
  const onTopOfCoverer = (o: MapObject) => coverer !== undefined && chain(ix, o.id).some(x => x.id === coverer.id)

  // 5. Ground: the material of any solid ground other than the top one is buried.
  const top = topGround(ix, here, standingOn)
  const buried = (o: MapObject) => o !== top && solidGround(ix, o)

  // 6. Stack.
  const values = new Map<string, { value: PropValue; depth: number; source: string; order: number }[]>()
  const push = (name: string, value: PropValue, depth: number, source: string, order: number) => {
    const list = values.get(name) ?? []
    list.push({ value, depth, source, order })
    values.set(name, list)
  }
  entries.forEach(({ o, depth }, order) => {
    const { value: props, from } = sourcedOf(ix, o)
    for (const [name, value] of Object.entries(props)) {
      if (from[name] === 'material' && buried(o)) continue
      const d = def(name)
      if (d?.shelterable && shelteredFrom.get(o.id)?.has(d.shelterable)) continue
      if (covered.has(name) && !onTopOfCoverer(o)) continue
      push(name, value, depth, o.id, order)
      // A flag such as Icy, or a weather bundle's ticked properties, gives others, which stack by their own rules.
      const granted = typeof value === 'object' ? Object.entries(value).filter(([g, on]) => on === true && d?.value.grants?.includes(g)).map(([g]) => g)
        : value === true ? d?.grants ?? [] : []
      for (const g of granted) if (!covered.has(g) || onTopOfCoverer(o)) push(g, true, depth, o.id, order)
    }
  })

  const out: Record<string, Resolved> = {}
  for (const [name, list] of values) {
    const rule = def(name)?.stack ?? 'top'
    const sources = [...new Set(list.map(x => x.source))]
    if (rule === 'each') { out[name] = { value: list.map(x => x.value), sources }; continue }
    if (rule === 'max') {
      const best = list.reduce((a, b) => (rank(b.value) > rank(a.value) ? b : a))
      out[name] = { value: best.value, sources }
      continue
    }
    if (rule === 'sum' && list.every(x => typeof x.value === 'number')) {
      out[name] = { value: list.reduce((n, x) => n + (x.value as number), 0), sources }
      continue
    }
    // top (and none): the highest layer wins; on a tie, the later object.
    const top = list.reduce((a, b) => (b.depth > a.depth || (b.depth === a.depth && b.order > a.order) ? b : a))
    out[name] = { value: top.value, sources: [top.source] }
  }
  return out
}

/** Order for `max`: yes beats no, a bigger number beats a smaller, and a value that blocks more beats one that blocks less. */
function rank(v: PropValue): number {
  if (v === true) return 1
  if (typeof v === 'number') return v
  if (typeof v === 'string') return v.split('+').length
  return 0
}

const blocksMove = (ix: MapIndex, o: MapObject) => Object.entries(propsOf(ix, o))
  .some(([name, v]) => propertyDef(name, ix.gameSet)?.effect === 'blocks-edge' && typeof v === 'string' && v.split('+').includes('move'))

/** How to treat things that open when asking whether you can get somewhere. */
export interface CrossOptions {
  /**
   * Count a shut or locked door, gate or portcullis as a way through, because someone could open it. The editor's
   * "can the Exit be reached" check and the generator use this; movement right now doesn't (VTTER-207).
   */
  throughDoors?: boolean
  /** Hexes that can't be entered at all, such as ones an enemy holds (VTTER-258). */
  blocked?: ReadonlySet<number>
  /** Hexes something at the table makes slow to enter, such as a wall that was raised (VTTER-372). */
  slow?: ReadonlySet<number>
  /** Never through a magic portal. */
  onFoot?: boolean
}

/**
 * Can an Entity cross the edge between neighbouring hexes `a` and `b`? An edge Route that blocks
 * move (a wall, a fence) stops it, unless a Portal on that edge lets it through. A Portal lets you
 * through when it doesn't block move: an opening, or a door or gate that is open. A shut one blocks
 * (VTTER-207); opening it during play is table state (VTTER-87). A window or arrow slit blocks on its own.
 */
export function canCross(map: MapLike, a: number, b: number, options: CrossOptions = {}): boolean {
  const ix = indexOf(map)
  const e = edgeBetween({ width: map.width, height: map.height }, a, b)
  if (e === null) return false
  const onEdge = ix.atEdge.get(e)
  if (!onEdge) return true
  const portals = onEdge.filter(o => o.kind === 'portal')
  if (portals.some(p => !blocksMove(ix, p) || (options.throughDoors && typeDef(p.type, map.gameSet)?.opens))) return true
  return !onEdge.some(o => blocksMove(ix, o))
}

/**
 * Where each Magic portal's hex leads: the hex of the magic portal it is linked to. Only a pair that links each other,
 * on one hex each, counts (VTTER-207).
 */
export function portalJumps(map: Pick<MapDoc, 'objects'> & Partial<Pick<MapDoc, 'gameSet'>>): Map<number, number> {
  const byId = new Map(map.objects.map(o => [o.id, o]))
  const out = new Map<number, number>()
  for (const o of map.objects) {
    if (!typeDef(o.type, map.gameSet)?.pairs) continue
    const partner = o.links?.length === 1 ? byId.get(o.links[0]) : undefined
    if (!partner || partner.type !== o.type || partner.links?.length !== 1 || partner.links[0] !== o.id) continue
    const from = [...decodeRuns(o.at)]
    const to = [...decodeRuns(partner.at)]
    if (from.length === 1 && to.length === 1) out.set(from[0], to[0])
  }
  return out
}

/** A change the ground makes to a Property of whoever is there, and the map property that makes it. */
export interface ActiveModifier extends MapModifier { property: string; sources: string[] }

/**
 * What hex `i` changes about an Entity there (VTTER-141): the `modifiers` of every `modifier` property on it, such as
 * water that adds 2 to cooling. A property stacks by its own rule first, so one that stacks as `each` counts once per
 * source, and any other counts once. The code knows how to change a Property and never which one it is.
 */
export function modifiersAt(map: MapLike, i: number, standingOn?: string | null): ActiveModifier[] {
  return Object.entries(resolveHex(map, i, standingOn)).flatMap(([name, r]) => {
    const def = propertyDef(name, map.gameSet)
    if (def?.effect !== 'modifier') return []
    const times = Array.isArray(r.value) ? r.value.filter(v => v !== false).length : 1
    return Array.from({ length: times }, () => (def.modifiers ?? []).map(m => ({ ...m, property: name, sources: r.sources }))).flat()
  })
}

/**
 * A Property's number after its modifiers, in the rule format's order (docs/object-model/rule-format.md, "Order and
 * stacking"): `set` (the last wins), then `add`, then `at-least` and `at-most`.
 */
export function modified(base: number, on: string, modifiers: readonly MapModifier[]): number {
  const mine = modifiers.filter(m => m.on === on)
  const of = (op: MapModifier['op']) => mine.filter(m => m.op === op).map(m => m.value)
  let n = of('set').at(-1) ?? base
  for (const v of of('add')) n += v
  for (const v of of('at-least')) n = Math.max(n, v)
  for (const v of of('at-most')) n = Math.min(n, v)
  return n
}

export type MoveCost = { cost: number } | { impassable: true }

/** The cost to enter hex `i` itself, ignoring edges: 1, the Difficult cost, or null for Impassable. */
export function hexCost(map: MapLike, i: number, standingOn?: string | null): number | null {
  const acting = Object.entries(resolveHex(map, i, standingOn))
    .filter(([, r]) => r.value === true)
    .map(([name]) => propertyDef(name, map.gameSet)?.effect)
  if (acting.includes('blocks-entry')) return null
  return acting.includes('enter-cost') ? difficultCost(gameSetOf(map.gameSet)) : 1
}

/**
 * The cost in zones of Speed to step from hex `from` into its neighbour `to` (core rules §6.3, 1 hex = 1 zone):
 * 1 for open ground, the GameSet's `difficultCost` for Difficult (never more than its `difficultCap`, however
 * many layers make it Difficult), and impassable for an Impassable hex or an edge you can't cross.
 */
export function enterCost(map: MapLike, from: number, to: number, standingOn?: string | null): MoveCost {
  if (!canCross(map, from, to)) return { impassable: true }
  const c = hexCost(map, to, standingOn)
  return c === null ? { impassable: true } : { cost: c }
}

/**
 * The cheapest cost in zones from `start` to every hex within `budget`, stopping early at `goal`. Stepping onto a Magic
 * portal also lets you step out at its partner.
 */
function search(map: MapLike, start: number, budget: number, goal: number | null, options: CrossOptions) {
  const grid: Grid = { width: map.width, height: map.height }
  const n = hexCount(grid)
  const dist = new Float64Array(n).fill(Infinity)
  const prev = new Int32Array(n).fill(-1)
  const costs = new Map<number, number | null>()
  const costInto = (to: number) => {
    if (!costs.has(to)) {
      const cost = hexCost(map, to)
      costs.set(to, cost !== null && options.slow?.has(to) ? Math.max(cost, difficultCost(gameSetOf(map.gameSet))) : cost)
    }
    return costs.get(to)!
  }
  const jumps = options.onFoot ? new Map<number, number>() : portalJumps(map)
  dist[start] = 0
  // Step costs are small whole numbers, so a bucket queue (Dial's algorithm) is enough.
  const buckets: number[][] = [[start]]
  for (let d = 0; d < buckets.length; d++) {
    for (const cur of buckets[d] ?? []) {
      if (dist[cur] !== d) continue
      if (cur === goal) return { dist, prev }
      const next = neighbours(grid, cur).filter(nb => canCross(map, cur, nb, options))
      const jump = jumps.get(cur)
      if (jump !== undefined) next.push(jump)
      for (const nb of next) {
        const c = costInto(nb)
        if (c === null || options.blocked?.has(nb)) continue
        const nd = d + c
        if (nd <= budget && nd < dist[nb]) {
          dist[nb] = nd
          prev[nb] = cur
          ;(buckets[nd] ??= []).push(nb)
        }
      }
    }
  }
  return { dist, prev }
}

/** The cheapest path from `start` to `goal`, in zones, or null if there is none. Proves a generated map can be crossed. */
export function shortestPath(map: MapLike, start: number, goal: number, options: CrossOptions = {}): { cost: number; path: number[] } | null {
  const { dist, prev } = search(map, start, Infinity, goal, options)
  if (!Number.isFinite(dist[goal])) return null
  const path = [goal]
  while (path[0] !== start) path.unshift(prev[path[0]])
  return { cost: dist[goal], path }
}

/** Every hex one can get to from `start` for at most `budget` zones, with what it costs. `start` itself is left out. */
export function reachable(map: MapLike, start: number, budget: number, options: CrossOptions = {}): Map<number, number> {
  const { dist } = search(map, start, budget, null, options)
  const out = new Map<number, number>()
  dist.forEach((d, i) => { if (i !== start && Number.isFinite(d)) out.set(i, d) })
  return out
}

/**
 * Where an object's material is buried under other ground: how many of its hexes, and what lies on top there. Empty
 * for anything whose material gives nothing that can be buried.
 */
export function buriedUnder(map: MapLike, id: string): { hexes: number; by: MapObject[] } {
  const ix = indexOf(map)
  const o = ix.byId.get(id)
  const by = new Set<MapObject>()
  let hexes = 0
  if (o && solidGround(ix, o) && Object.values(sourcedOf(ix, o).from).includes('material')) {
    for (const i of decodeRuns(o.at)) {
      const top = topGround(ix, ix.atHex[i] ?? [])
      if (top && top !== o) { hexes++; by.add(top) }
    }
  }
  return { hexes, by: [...by] }
}
