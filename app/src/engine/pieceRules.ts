// What a GameSet says about tokens on a Game's stage map (VTTER-112): the `pieces` block of its map.json. It imports
// nothing, so the app, the API and the importer's `gameset check` read it the same way.

/** The movement kinds the app can measure. Another kind reads fine, but only the GM can move tokens with it. */
export const MOVEMENT_KINDS = ['hex'] as const

export interface RangeBand {
  id: string; label: string
  /** The farthest it reaches, in hexes. 0 is the same hex. */
  max: number
  /** The same in the GameSet's own measure, such as "10 ft", where it has one. */
  size?: string
  /** Shown beside the label, such as who can reach that far. */
  note?: string
}
/**
 * What distances are written in (VTTER-372): the unit's short name and how much of it one hex is. Sizes are kept in it, so they mean the
 * same on another grid or none; hexes are only how today's maps count them.
 */
export interface Measure { unit: string; hex: number }

/** A band by name, with how far it is where the GameSet measures that. */
export const bandName = (b: Pick<RangeBand, 'label' | 'size'>): string => (b.size ? `${b.label} (${b.size})` : b.label)
/** How many hexes a size is, whole ones only. A GameSet with no measure counts in hexes. */
export const hexesIn = (measure: { hex?: number } | undefined, size: number): number => Math.floor(size / (measure?.hex ?? 1))
export interface Mark {
  id: string
  label: string
  /** A flag is on or off; a link joins two tokens. */
  type: 'flag' | 'link'
  /** The flag that says its token is out of play (VTTER-306): a fight sets and clears it for those in it. One mark at most. */
  out?: true
}

/** Who a Move may pass through: everyone, its own side or nobody. */
export const PASS = ['any', 'allies', 'none'] as const
/** What a token that is out of play does to its hex (VTTER-306): fills it as before, lets a Move pass through, or leaves it free. */
export const OUT = ['fills', 'pass', 'free'] as const
/** Whether two tokens may end in one hex, who a Move may pass through, and what one that is out of play still fills. */
export interface Occupancy { shared: boolean; pass: (typeof PASS)[number]; out: (typeof OUT)[number] }

export interface PieceRules {
  /** A GameSet that says nothing lets tokens share and pass anywhere. */
  occupancy: Occupancy
  /** Whether a player's move may enter a hex with nothing drawn on it (VTTER-304). A GameSet that says nothing allows it. */
  enterBlank: boolean
  movement: string
  /** The sheet's derived value that is how far a character moves. */
  speed: string
  /** Which list of the adventure holds the name an Entity's `ref` points into, by the `ref` field. */
  names: Record<string, 'enemies' | 'npcs'>
  /** What distances are written in. Without it, they are in hexes. */
  measure?: Measure
  /** Nearest first. */
  ranges: RangeBand[]
  marks: Mark[]
  /**
   * What a player may do to a door on the map themselves (VTTER-209): how many hexes away they may be, and what trying its lock is
   * called. Without it only the GM opens and shuts them.
   */
  doors?: { reach: number; tryLock: string }
}

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/

/** Reads the block, throwing on anything the app couldn't use. */
export function readPieceRules(raw: unknown): PieceRules {
  const bad = (why: string): never => { throw new Error(`pieces: ${why}`) }
  if (!raw || typeof raw !== 'object') bad('must be an object')
  const r = raw as Record<string, unknown>
  const word = (v: unknown, at: string) => (typeof v === 'string' && v ? v : bad(`${at} must be a word`)) as string
  const rows = (v: unknown, at: string) => {
    if (!Array.isArray(v)) return bad(`${at} must be a list`)
    const ids = new Set<string>()
    return (v as Record<string, unknown>[]).map(row => {
      if (typeof row?.id !== 'string' || !ID.test(row.id) || ids.has(row.id)) bad(`${at} needs a different id on each row`)
      ids.add(row.id as string)
      return { ...row, id: row.id as string, label: word(row.label, `${at}.${String(row.id)}.label`) }
    })
  }
  const m = r.measure as Record<string, unknown> | undefined
  if (m !== undefined && (!m || typeof m !== 'object' || typeof m.hex !== 'number' || !Number.isInteger(m.hex) || m.hex < 1)) bad('measure needs hex, how much one hex is, a whole number')
  const measure = m && { unit: word(m.unit, 'measure.unit'), hex: m.hex as number }
  const ranges = rows(r.ranges, 'ranges').map((row) => {
    const max = (row as Record<string, unknown>).max
    if (typeof max !== 'number' || !Number.isInteger(max) || max < 0) bad(`ranges.${row.id}.max must be a whole number`)
    const note = (row as Record<string, unknown>).note
    return { id: row.id, label: row.label, max: hexesIn(measure, max as number), ...(measure ? { size: `${max as number} ${measure.unit}` } : {}), ...(note === undefined ? {} : { note: word(note, `ranges.${row.id}.note`) }) }
  })
  if (ranges.some((b, i) => i > 0 && b.max <= ranges[i - 1].max)) bad('ranges must run from nearest to farthest')
  const marks = rows(r.marks ?? [], 'marks').map((row) => {
    const type = (row as Record<string, unknown>).type
    if (type !== 'flag' && type !== 'link') bad(`marks.${row.id}.type is flag or link`)
    const out = (row as Record<string, unknown>).out
    if (out !== undefined && (out !== true || type !== 'flag')) bad(`marks.${row.id}.out is true, on a flag`)
    return { id: row.id, label: row.label, type: type as Mark['type'], ...(out ? { out: true as const } : {}) }
  })
  if (marks.filter(m => m.out).length > 1) bad('only one mark says a token is out')
  const names = (r.names ?? {}) as Record<string, unknown>
  if (Object.values(names).some(v => v !== 'enemies' && v !== 'npcs')) bad('names point at enemies or npcs')
  const o = (r.occupancy ?? { shared: true, pass: 'any' }) as Record<string, unknown>
  if (typeof o.shared !== 'boolean' || !PASS.includes(o.pass as never)) bad(`occupancy needs shared (true or false) and pass (${PASS.join(', ')})`)
  const out = o.out ?? 'fills'
  if (!OUT.includes(out as never)) bad(`occupancy.out is one of ${OUT.join(', ')}`)
  const enterBlank = r.enterBlank ?? true
  if (typeof enterBlank !== 'boolean') bad('enterBlank must be true or false')
  const d = r.doors as Record<string, unknown> | undefined
  if (d !== undefined && (!d || typeof d !== 'object' || !Number.isInteger(d.reach) || (d.reach as number) < 1)) bad('doors.reach must be a whole number, 1 or more')
  const doors = d && { reach: d.reach as number, tryLock: word(d.tryLock, 'doors.tryLock') }
  return { ...(doors ? { doors } : {}), ...(measure ? { measure } : {}), enterBlank: enterBlank as boolean, occupancy: { shared: o.shared as boolean, pass: o.pass as Occupancy['pass'], out: out as Occupancy['out'] }, movement: word(r.movement, 'movement'), speed: word(r.speed, 'speed'), names: names as PieceRules['names'], ranges, marks }
}
