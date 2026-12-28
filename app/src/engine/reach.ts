// Whether an attack reaches (VTTER-240): the range between two tokens against how far an action goes, and the hexes an area
// covers. Pure, shared by the API (which decides) and the app (which shows). Bands and their names come from the GameSet's
// map rules, and each action's reach from its fight file, so nothing here names a game's ranges.
import { axial, colOf, distance, hexCount, indexOf, inGrid, isHex, rowOf, type Grid } from './hex.ts'
import { bandName, type RangeBand } from './pieceRules.ts'

/** Where the fighters stand, as far as whoever is asking may know. */
export interface Field {
  grid: Grid
  /** Nearest first. */
  ranges: RangeBand[]
  /** How much of the GameSet's measure one hex is, for a size written in it. Without it, sizes are in hexes. */
  hex?: number
  /** By fighter, the hex its token is in. One with no token, or with one that isn't shown to whoever asks, is absent. */
  at: Record<string, number>
}

/**
 * What an action covers beyond one target: hexes around the one picked, around whoever acts, or a line or a cone from whoever acts
 * towards the one picked. A cone is as many degrees wide as its angle.
 */
export type Shape = { kind: 'burst'; hexes: number } | { kind: 'around' } | { kind: 'line' } | { kind: 'cone'; angle: number }
  /** A row of hexes from the one picked, towards another. One that stays there is a wall (walls.ts). */
  | { kind: 'strip'; hexes: number }

/** How far an action goes. No `reach` means the app can't tell. */
export interface Extent { reach?: RangeBand; shape?: Shape }

/** Why something `hexes` away can't be attacked, or null when it can, or when the app can't tell how far the attack goes. */
export function whyNot(ranges: RangeBand[], hexes: number, reach: RangeBand | undefined): string | null {
  if (!reach || hexes <= reach.max) return null
  const band = ranges.find(b => hexes <= b.max)
  return `${band?.label ?? 'Out of range'}. This attack reaches ${bandName(reach)}`
}

/** How a target stands: in range, out of it and why, or not known, as when either has no token to measure from. */
export type Standing = 'in' | 'unknown' | { why: string }

export function standing(field: Field, reach: RangeBand | undefined, from: string, to: string): Standing {
  const [a, b] = [field.at[from], field.at[to]]
  if (!reach || a === undefined || b === undefined) return 'unknown'
  const why = whyNot(field.ranges, distance(field.grid, a, b), reach)
  return why === null ? 'in' : { why }
}

/** The hexes within `hexes` of one, itself among them. */
export function disc(g: Grid, centre: number, hexes: number): number[] {
  const out: number[] = []
  const [col, row] = [colOf(g, centre), rowOf(g, centre)]
  for (let r = Math.max(0, row - hexes - 1); r <= Math.min(g.height - 1, row + hexes + 1); r++) {
    for (let c = Math.max(0, col - hexes); c <= Math.min(g.width - 1, col + hexes); c++) {
      const i = indexOf(g, c, r)
      if (distance(g, centre, i) <= hexes) out.push(i)
    }
  }
  return out
}

/** The hexes of a straight line from one hex through another, `hexes` long, the first left out. */
export function ray(g: Grid, from: number, through: number, hexes: number): number[] {
  const n = distance(g, from, through)
  if (n === 0) return []
  const [a, b] = [axial(g, from), axial(g, through)]
  const out: number[] = []
  for (let k = 1; k <= hexes; k++) {
    // A hair to one side, so a line along the border of two hexes always falls the same way.
    const q = a.q + ((b.q - a.q) * k) / n + 1e-6
    const r = a.r + ((b.r - a.r) * k) / n + 2e-6
    const s = -q - r
    let [rq, rr] = [Math.round(q), Math.round(r)]
    const rs = Math.round(s)
    const [dq, dr, ds] = [Math.abs(rq - q), Math.abs(rr - r), Math.abs(rs - s)]
    if (dq > dr && dq > ds) rq = -rr - rs
    else if (dr > ds) rr = -rq - rs
    const row = rr + (rq - (rq & 1)) / 2
    if (!inGrid(g, rq, row)) break
    out.push(indexOf(g, rq, row))
  }
  return out
}

/** The direction from one hex's middle to another's, in degrees, clockwise from the right as a map is drawn. */
function heading(g: Grid, from: number, to: number): number {
  const [a, b] = [axial(g, from), axial(g, to)]
  const [q, r] = [b.q - a.q, b.r - a.r]
  return (Math.atan2(Math.sqrt(3) * (r + q / 2), 1.5 * q) * 180) / Math.PI
}

/**
 * The hexes of a cone from one hex towards another, `hexes` long and `angle` degrees wide, the first left out. It points one of six
 * ways, each between two rows of hexes, so it covers as many whichever way it is turned: at 60 degrees, 2 hexes, then 3, then 4.
 */
export function cone(g: Grid, from: number, towards: number, hexes: number, angle: number): number[] {
  if (from === towards) return []
  // Halfway between two of the six, it always turns the same way.
  const aim = Math.floor(heading(g, from, towards) / 60 + 0.5 + 1e-9) * 60
  return disc(g, from, hexes).filter((hex) => {
    if (hex === from) return false
    const off = Math.abs(((heading(g, from, hex) - aim + 540) % 360) - 180)
    return off <= angle / 2 + 1e-6
  })
}

/** Whether a shape needs a hex picked for it. */
export const needsHex = (shape: Shape) => shape.kind !== 'around'
/** Whether a shape starts at whoever acts and is only turned, so any hex but their own will do to aim it. */
export const turns = (shape: Shape) => shape.kind === 'line' || shape.kind === 'cone'

/** The hexes of a strip that starts in one hex and runs towards another, or only the first with no way picked for it. */
export const strip = (g: Grid, start: number, towards: number | undefined, hexes: number): number[] =>
  [start, ...(towards === undefined ? [] : ray(g, start, towards, hexes - 1))]

/** The hexes an area covers, or why it can't go there. `hex` is the one picked, for a shape that needs one, and `towards` the way a wall runs from it. */
export function covered(field: Pick<Field, 'grid' | 'ranges'>, aim: Extent, from: number, hex?: number, towards?: number): { cells: number[] } | { why: string } {
  const { grid } = field
  const { shape, reach } = aim
  // As far as the map goes, where the app can't tell how far.
  const far = reach?.max ?? hexCount(grid)
  if (!shape || shape.kind === 'around') return { cells: disc(grid, from, far) }
  if (hex === undefined || !isHex(grid, hex)) return { why: 'Pick a hex on the map' }
  if (shape.kind === 'strip') {
    if (hex === from) return { why: 'Pick a hex for it to start in, not your own' }
    const why = whyNot(field.ranges, distance(grid, from, hex), reach)
    return why === null ? { cells: strip(grid, hex, towards, shape.hexes) } : { why }
  }
  if (shape.kind !== 'burst') {
    if (hex === from) return { why: 'Pick a hex to aim at, not your own' }
    return { cells: shape.kind === 'line' ? ray(grid, from, hex, far) : cone(grid, from, hex, far, shape.angle) }
  }
  const why = whyNot(field.ranges, distance(grid, from, hex), reach)
  return why === null ? { cells: disc(grid, hex, shape.hexes) } : { why }
}

/** Who stands in an area, in the order they are given. */
export const within = (at: Record<string, number>, cells: number[], ids: string[]): string[] => {
  const set = new Set(cells)
  return ids.filter(id => at[id] !== undefined && set.has(at[id]))
}
