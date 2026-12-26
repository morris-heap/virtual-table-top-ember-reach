/**
 * What the content of a package may say (docs/package-format.md): where one thing names another, that it is there, and
 * that nothing belonging to an account got in. It checks the connections only. Whether an adventure or a map is a good
 * one is checked by whatever saves it, with the same reader as for one made in the app.
 */
import app from '../../../../data/app.json'
import { MEDIA_TYPES } from './media.ts'

type Say = (path: string, problem: string) => void
type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** The GameSet version of a GameSet package. */
export const GAMESET_FILE = 'content/gameset.json'
/** What each folder of a story package holds, one file each. */
const FOLDERS = { mythos: 'a Mythos', sagas: 'a Saga', adventures: 'an adventure', maps: 'a map' } as const
type Folder = keyof typeof FOLDERS
const STORY_FILE = /^content\/(mythos|sagas|adventures|maps)\/[^/]+\.json$/
const folderOf = (path: string) => STORY_FILE.exec(path)?.[1] as Folder | undefined

/** Every value inside a JSON value, with where it is. It keeps its own list, so deep nesting can't overflow the stack. */
function* walk(root: unknown): Generator<{ at: string; key?: string; value: unknown }> {
  const todo: { at: string; key?: string; value: unknown }[] = [{ at: '', value: root }]
  for (let next = todo.pop(); next; next = todo.pop()) {
    yield next
    const { at, value } = next
    if (Array.isArray(value)) value.forEach((v, i) => todo.push({ at: `${at}[${i}]`, value: v }))
    else if (isObj(value)) for (const [key, v] of Object.entries(value)) todo.push({ at: at ? `${at}.${key}` : key, key, value: v })
  }
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
/** The names the API stores an owner, a player and a member under. */
const PRIVATE_KEYS = new Set(['ownerId', 'playerId', 'memberId', 'gmId'])
/** A Cognito id, a stored id, or a key with one in it. Not a web address, which may hold anyone's. */
const STORED_ID = new RegExp(`^[\\w#/.-]*${UUID}[\\w#/.-]*$`, 'i')
/** The id the API gives an uploaded image, and the one-way key of an image or portrait in the bucket. */
const IMAGE_ID = /^img-[0-9a-f]{8}-[0-9a-f]{4}$/
const IMAGE_KEY = /^[a-z]+\/[0-9a-f]{32}(\/|$)/
const PLAYER_ID = new RegExp(`^${app.playerIdPrefix}-[A-Z0-9]{5,6}$`)
const SIGNED_LINK = /[?&]X-Amz-/i

function privateThing(text: string): string | null {
  if (STORED_ID.test(text) || IMAGE_ID.test(text) || IMAGE_KEY.test(text)) return 'an id or key from the account it was made in'
  if (PLAYER_ID.test(text)) return 'a player ID'
  return SIGNED_LINK.test(text) ? 'a signed link' : null
}

/** Refuses what belongs to an account rather than to the content. */
export function checkPrivate(path: string, value: unknown, say: Say) {
  const own = privateThing(path)
  if (own) say(path, `is named after ${own}`)
  for (const { at, key, value: v } of walk(value)) {
    if (key !== undefined && PRIVATE_KEYS.has(key)) say(path, `${at} names an account, which a package never does`)
    const found = (typeof v === 'string' ? privateThing(v) : null) ?? (key === undefined ? null : privateThing(key))
    if (found) say(path, `${at || 'it'} holds ${found}, which a package never does`)
  }
}

/**
 * A GameSet version is packed exactly as published, so it names its media the way it always does: by their path in the
 * app's public folder. Each is at that path under media/.
 */
export function checkGameSet(value: unknown, gameSet: { id: string; version: string }, types: string[], has: (path: string) => boolean, say: Say) {
  const v = isObj(value) ? value : {}
  if (v.gameSet !== gameSet.id || v.version !== gameSet.version) {
    say(GAMESET_FILE, `is ${String(v.gameSet)} ${String(v.version)}, but the manifest says ${gameSet.id} ${gameSet.version}`)
  }
  const extensions = types.flatMap(t => MEDIA_TYPES[t]?.extensions ?? [])
  const mediaPath = new RegExp(`^[\\w./-]+\\.(${extensions.join('|')})$`, 'i')
  for (const { at, value: x } of walk(value)) {
    if (typeof x === 'string' && mediaPath.test(x) && !has(`media/${x}`)) say(GAMESET_FILE, `${at} names ${x}, which isn't in the package`)
  }
}

/** The file a reference names, or null for anything else. */
const fileOf = (v: unknown) => (isObj(v) && typeof v.$file === 'string' ? v.$file : null)
const isBuiltIn = (v: unknown) => isObj(v) && v.source === 'builtin' && typeof v.id === 'string' && v.id !== ''

/** Checks one file of a story package: its place, its GameSet and everything it names. */
export function checkStory(path: string, value: unknown, gameSet: string, has: (path: string) => boolean, say: Say) {
  const folder = folderOf(path)
  if (!folder) return say(path, `isn't in a folder a story package has (${Object.keys(FOLDERS).join(', ')})`)
  if (!isObj(value)) return say(path, `isn't ${FOLDERS[folder]}`)
  if (value.gameSet !== gameSet) say(path, `is for the GameSet "${String(value.gameSet)}", but the package is for "${gameSet}"`)

  for (const { at, value: v } of walk(value)) {
    if (!isObj(v) || !Object.hasOwn(v, '$file')) continue
    if (typeof v.$file !== 'string' || Object.keys(v).length > 1) say(path, `${at || 'it'} isn't a reference the app can read`)
    else if (!has(v.$file)) say(path, `${at} names ${v.$file}, which isn't in the package`)
  }

  /** `v` must name a file of this sort (or, where it may, something built in). Whether it is there is checked above. */
  const names = (at: string, v: unknown, sort: Folder | 'media', builtIn = false) => {
    if (builtIn && isBuiltIn(v)) return
    const file = fileOf(v)
    const right = file !== null && (sort === 'media' ? file.startsWith('media/') : folderOf(file) === sort)
    if (!right) say(path, `${at} must name ${sort === 'media' ? 'an image' : FOLDERS[sort]} in the package${builtIn ? ', or a built-in one' : ''}`)
  }
  if (folder === 'sagas' || folder === 'maps') {
    if (value.mythos !== undefined && value.mythos !== null) names('mythos', value.mythos, 'mythos')
  }
  if (folder === 'sagas') listOf(value.adventures).forEach((v, i) => names(`adventures[${i}]`, v, 'adventures', true))
  if (folder === 'adventures') checkAdventure(value, names, problem => say(path, problem))
}

type Names = (at: string, v: unknown, sort: Folder | 'media', builtIn?: boolean) => void

/** An adventure's scenes name its own foes, NPCs and images by the ids it gives them, and maps by file. */
function checkAdventure(a: Obj, names: Names, say: (problem: string) => void) {
  const idsOf = (key: string) => {
    const ids = new Set<unknown>()
    listOf(a[key]).forEach((x, i) => {
      const id = isObj(x) ? x.id : undefined
      if (typeof id !== 'string') say(`${key}[${i}] has no id`)
      else if (ids.has(id)) say(`${key}[${i}] has the id "${id}", which another one has`)
      ids.add(id)
    })
    return ids
  }
  const own = { enemies: idsOf('enemies'), npcs: idsOf('npcs'), images: idsOf('images') }
  const known = (at: string, id: unknown, list: keyof typeof own) => {
    if (!own[list].has(id)) say(`${at} names "${String(id)}", which isn't one of the adventure's ${list}`)
  }
  listOf(a.images).forEach((x, i) => names(`images[${i}].file`, isObj(x) ? x.file : undefined, 'media'))
  for (const list of ['enemies', 'npcs'] as const) {
    listOf(a[list]).forEach((x, i) => {
      if (isObj(x) && x.portrait !== undefined) names(`${list}[${i}].portrait`, x.portrait, 'media')
    })
  }
  listOf(a.scenes).forEach((s, i) => {
    if (!isObj(s)) return
    const at = `scenes[${i}]`
    listOf(s.enemies).forEach((x, k) => known(`${at}.enemies[${k}]`, isObj(x) ? x.id : x, 'enemies'))
    listOf(s.npcs).forEach((x, k) => known(`${at}.npcs[${k}]`, x, 'npcs'))
    const stage = isObj(s.stage) ? s.stage : {}
    if (stage.kind === 'map') names(`${at}.stage.map`, stage.map, 'maps', true)
    if (stage.kind === 'image') known(`${at}.stage.imageId`, stage.imageId, 'images')
    if (stage.kind === 'slides') listOf(stage.imageIds).forEach((x, k) => known(`${at}.stage.imageIds[${k}]`, x, 'images'))
  })
}
