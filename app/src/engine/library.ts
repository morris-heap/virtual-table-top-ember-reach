// A GameSet's libraries of ready-made enemies and NPCs (data/gamesets/<id>/library.json, through
// data/gamesets/shipped.json, VTTER-252), with search. Adding one to an adventure copies it, so the author can then edit
// their copy. Names no game: a foe's own fields are its GameSet's (`foe.fields` in adventure.json).
import shipped from '../../../data/gamesets/shipped.json'
import type { AdventureRules } from '../../../api/src/gameset.ts'
import type { Enemy, Npc } from '../api/types.ts'

/** A library foe: a stat block of its GameSet, and what it is searched by. */
export type LibraryEnemy = Enemy & { levelMin: number; levelMax: number; tags: string[] }
export interface LibraryNpc extends Npc { tags: string[] }

/** `hint` is the search box's example. */
export interface Library<T> { hint: string; entries: T[] }
/** `adds` gives a foe of the library more of its stat block's fields, by its id (VTTER-370). */
type SavedLibrary = Omit<GameSetLibrary, 'enemies'> & { enemies: Library<LibraryEnemy> & { adds?: Record<string, Partial<Enemy>> } }
export interface GameSetLibrary { enemies: Library<LibraryEnemy>; npcs: Library<LibraryNpc> }

const LIBRARIES = new Map<string, GameSetLibrary>()

/** Adds a GameSet's library, and returns the way to take it out again. Tests add their own. */
export function registerLibrary(id: string, library: GameSetLibrary): () => void {
  LIBRARIES.set(id, library)
  return () => { LIBRARIES.delete(id) }
}

for (const [id, entry] of Object.entries(shipped.gameSets) as [string, { library?: unknown }][]) {
  if (!entry.library) continue
  const { enemies: { adds = {}, ...enemies }, npcs } = entry.library as SavedLibrary
  registerLibrary(id, { npcs, enemies: { ...enemies, entries: enemies.entries.map(e => ({ ...e, ...adds[e.id] }) as LibraryEnemy) } })
}

/** The library of a GameSet, or undefined when it has none: the editor then offers none. */
export const libraryOf = (gameSet: string): GameSetLibrary | undefined => LIBRARIES.get(gameSet)

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean)
const matches = (haystack: string, q: string) => words(q).every(w => haystack.includes(w))

export interface EnemyQuery { text: string; tier: string; level: number | null }

/** Library enemies matching every search word in the name, tier, tags and line fields, then the tier and level filters. */
export function searchEnemies(q: EnemyQuery, all: LibraryEnemy[], rules: AdventureRules): LibraryEnemy[] {
  const lineFields = rules.foe.fields.filter(f => f.type === 'lines').map(f => f.id)
  const linesOf = (e: LibraryEnemy) => lineFields.flatMap(id => (Array.isArray(e[id]) ? e[id] as string[] : []))
  return all.filter(e =>
    (!q.tier || e.tier === q.tier) &&
    (q.level === null || (e.levelMin <= q.level && q.level <= e.levelMax)) &&
    matches([e.name, e.tier, ...e.tags, ...linesOf(e)].join(' ').toLowerCase(), q.text))
}

export interface NpcQuery { text: string; attitude: string }

export function searchNpcs(q: NpcQuery, all: LibraryNpc[]): LibraryNpc[] {
  return all.filter(n =>
    (!q.attitude || n.attitude === q.attitude) &&
    matches([n.name, n.role, n.attitude, ...n.tags, n.description].join(' ').toLowerCase(), q.text))
}

/** The copy that goes into an adventure: the library's search fields dropped. */
export function enemyFromLibrary(e: LibraryEnemy): Enemy {
  const { levelMin: _min, levelMax: _max, tags: _t, ...enemy } = e
  return structuredClone(enemy) as Enemy
}

export function npcFromLibrary(n: LibraryNpc): Npc {
  const { tags: _t, ...npc } = n
  return structuredClone(npc)
}
