// Walls that stay on a Game's stage map (VTTER-372, docs/decisions/2026-12-28-walls-that-stay.md): a row of hexes raised by an action, that
// nobody can enter or that is slow to enter, for some rounds or until the scene ends. Pure, shared by the API (which keeps
// them in the live state) and the app (which draws them). How long one is, how long it stays and what it does are the GameSet's.

/** What a wall does to whoever would enter it. */
export const WALL_DOES = ['blocks', 'slows'] as const

/** What a GameSet says of the wall an action raises. */
export interface WallRule {
  does: (typeof WALL_DOES)[number]
  /** Only those who were against whoever raised it are held back. */
  only?: 'foes'
  /** How many rounds it stays, this one among them. Without it, until the scene ends. */
  rounds?: number
}

export interface Wall {
  id: string
  /** What raised it, and who. */
  label: string
  by: string
  cells: number[]
  does: WallRule['does']
  only?: 'foes'
  /** Raised by the characters' foes. */
  hostile: boolean
  /** It is gone as this round starts, or as the fight ends. */
  until?: number
}

/** The most walls one map keeps. The oldest goes first. */
export const MAX_WALLS = 30

/** The hexes walls close to a mover, and those they make slow. `hostile` is whether the mover is one of the characters' foes. */
export function wallsAround(walls: readonly Pick<Wall, 'cells' | 'does' | 'only' | 'hostile'>[], hostile: boolean): { blocked: Set<number>; slow: Set<number> } {
  const held = walls.filter(w => w.only === undefined || w.hostile !== hostile)
  const cells = (does: WallRule['does']) => new Set(held.filter(w => w.does === does).flatMap(w => w.cells))
  return { blocked: cells('blocks'), slow: cells('slows') }
}

/** The walls that still stand with the fight in this round, or with no fight on, and those that are gone. */
export function stillUp(walls: readonly Wall[], round: number | null): { up: Wall[]; gone: Wall[] } {
  const over = (w: Wall) => w.until !== undefined && (round === null || round >= w.until)
  return { up: walls.filter(w => !over(w)), gone: walls.filter(over) }
}

/** What a wall does and how long it stays, in words any game can use. `left` is how many rounds it has, this one among them. */
export function wallText(w: Pick<Wall, 'does' | 'only' | 'hostile'> & { left?: number }): string {
  const held = w.only ? (w.hostile ? 'the characters' : 'foes') : null
  const does = w.does === 'blocks' ? (held ? `${held} can't enter it` : 'nobody can enter it') : `slow to enter${held ? ` for ${held}` : ''}`
  return `${does}, ${w.left === undefined ? 'until the scene ends' : w.left === 1 ? 'until this round ends' : `for ${w.left} rounds`}`
}
