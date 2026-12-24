// The adventures that ship with the game (data/adventures), served only by the API (VTTER-237).
// They used to be bundled into the app, which put every scene and secret in every browser. A new one is a new file in
// data/adventures, gathered into data/gamesets/built-ins.json by tools/gameset-guard/shipped.mjs (VTTER-252): no code
// changes, and the app reads the list from `GET /built-ins`. Never import this file in the app.
import builtIns from '../../data/gamesets/built-ins.json'
import { gameSetOfAdventure, type AdventureCounter, type AdventurePrompt, type Enemy, type Npc, type Scene } from './adventure.ts'
import { withMapIds } from './built-in-map.ts'
import { migrateAdventure } from './migrate.ts'

/** A built-in adventure in full: scenes, foes, NPCs with their secrets. Only a GM, a solo player or the spoiler button gets this. */
export interface BuiltInAdventure {
  id: string
  /** The GameSet it is written for (VTTER-248). A file that names none is the default GameSet's. */
  gameSet: string
  title: string
  summary: string
  levelMin: number
  levelMax: number
  hours: string
  soloPlayable: boolean
  scenes: Scene[]
  hooks: string[]
  enemies: Enemy[]
  npcs: Npc[]
  counters?: AdventureCounter[]
  prompts?: AdventurePrompt[]
  /** What its scenes' stages may show (VTTER-223): files in app/public/scenes/<id>/. */
  images?: { id: string; name: string; file: string }[]
  /** Which of `images` stands for the whole adventure where it is offered (VTTER-320). It is public: anyone may see it. */
  poster?: string
  /** Ids it had before a rename, which saved Games and links may still hold. Never sent. */
  formerIds?: string[]
}

/** What anyone may read of a built-in adventure before choosing it: no scenes, foes, NPCs or hooks. */
export type BuiltInSummary = Pick<BuiltInAdventure, 'id' | 'gameSet' | 'title' | 'summary' | 'levelMin' | 'levelMax' | 'hours' | 'soloPlayable'> & {
  /** Its poster, as a path in app/public. */
  image?: string
}

// A file may still write a scene's one `text` field (VTTER-222): it is read as GM notes, as a saved adventure's is.
const ALL: BuiltInAdventure[] = (builtIns.adventures as unknown as BuiltInAdventure[])
  .map(a => withMapIds(migrateAdventure(a)))
  .map(a => ({ ...a, gameSet: gameSetOfAdventure(a) }))

/** Ids of the built-in adventures. An id one had before is in its file's `formerIds`. */
export const BUILT_IN_IDS: string[] = ALL.map(a => a.id)

const FORMER_IDS = new Map(ALL.flatMap(a => (a.formerIds ?? []).map(old => [old, a.id] as const)))

/**
 * Today's id for a built-in adventure (VTTER-199); any other id, as it is. A Game's adventure reference is translated
 * when it is read or saved, and the app accepts an old id in a link.
 */
export function builtInId(id: string): string {
  return FORMER_IDS.get(id) ?? id
}

/** A built-in adventure by id. An old id (a Game or a link from before a rename) finds the adventure it became. */
export function findBuiltIn(slug: string): BuiltInAdventure | undefined {
  const id = builtInId(slug.toLowerCase())
  return ALL.find(a => a.id === id)
}

/** A picture's file name in an adventure's data. */
export const FILE = /^[a-z0-9][a-z0-9-]{0,60}\.(webp|jpg|png)$/

/**
 * A built-in adventure's scene image: its `images` name each one's `file`, which ships with the app in
 * app/public/scenes/<adventure id>/. The path is relative to the app's own address.
 */
export function builtInImage(a: Pick<BuiltInAdventure, 'id' | 'images'>, imageId: string): string | null {
  const file = a.images?.find(x => x.id === imageId)?.file
  return typeof file === 'string' && FILE.test(file) ? `scenes/${a.id}/${file}` : null
}


/** Field by field, so a note in the data file (like `$comment`) or anything added later never rides along. */
export function builtInSummary(a: BuiltInAdventure): BuiltInSummary {
  const image = a.poster === undefined ? null : builtInImage(a, a.poster)
  return { id: a.id, gameSet: a.gameSet, title: a.title, summary: a.summary, levelMin: a.levelMin, levelMax: a.levelMax, hours: a.hours, soloPlayable: a.soloPlayable, ...(image ? { image } : {}) }
}

/** The whole adventure, field by field. */
export function fullBuiltIn(a: BuiltInAdventure): BuiltInAdventure {
  return { ...builtInSummary(a), scenes: a.scenes, hooks: a.hooks, enemies: a.enemies, npcs: a.npcs, ...(a.counters ? { counters: a.counters } : {}), ...(a.prompts ? { prompts: a.prompts } : {}) }
}

export function listBuiltIns(): BuiltInSummary[] {
  return ALL.map(builtInSummary)
}
