// A story package's files (VTTER-324, docs/package-format.md), from things already read: a Mythos, its Sagas, their adventures and
// maps. Each thing is built field by field and gets a name of this package's own, so no stored id, key or link goes in.
// Who can read a thing stays with the account, so `visibility` never goes in either. Pure: storyExport.ts does the reading.
import shipped from '../../../data/gamesets/shipped.json'
import { MEDIA_TYPES } from '../../../tools/importer/src/package/media.ts'
import { jsonFile, PACKAGE_LIMITS, type Bytes, type PackageParts } from '../../../tools/importer/src/package/package.ts'
import type { AdventureDraft, AdventureRef, MythosDraft, Scene } from '../api/types.ts'
import type { MapDoc } from './mapModel.ts'

/** `bytes` is null when the image couldn't be fetched. */
export interface StoryImage { id: string; name: string; bytes: Bytes | null }
/** The portrait of one of an adventure's foes or NPCs. */
export interface StoryPortrait { list: 'enemies' | 'npcs'; id: string; name: string; bytes: Bytes | null }
export interface StoryAdventure { id: string; draft: AdventureDraft; images: StoryImage[]; portraits: StoryPortrait[] }
export interface StorySaga {
  title: string
  summary: string
  /** Set in the story's Mythos. */
  inMythos: boolean
  /** In the author's order. One that isn't in the story is left out. */
  adventures: AdventureRef[]
}
/** Everything one export holds. */
export interface Story {
  name: string
  gameSet: string
  /** `id` tells which maps belong to it, and never goes in the package. */
  mythos: { id: string; draft: MythosDraft } | null
  sagas: StorySaga[]
  adventures: StoryAdventure[]
  maps: MapDoc[]
  /** What was deleted since something here named it, one line each, for the author. */
  leftOut: string[]
}

/** The newest published version of each GameSet, which is the one the app runs. */
const VERSIONS = shipped.gameSets as Record<string, { version?: string }>
export const versionOf = (gameSet: string): string | undefined => (Object.hasOwn(VERSIONS, gameSet) ? VERSIONS[gameSet].version : undefined)

/** The ending of an image's file, by what its bytes are, or null when a story can't hold it. */
export function imageEnding(bytes: Bytes): string | null {
  const type = PACKAGE_LIMITS.media.story.contentTypes.find(t => MEDIA_TYPES[t]?.problem(bytes) === null)
  return type ? MEDIA_TYPES[type].extensions[0] : null
}

/** The images that couldn't be fetched, one line each. */
export const missingImages = (story: Story): string[] => story.adventures.flatMap(a => [
  ...a.images.filter(x => !x.bytes).map(x => `The image “${x.name}” in “${a.draft.title}”`),
  ...a.portraits.filter(x => !x.bytes).map(x => `The portrait of ${x.name} in “${a.draft.title}”`),
])

type FileRef = { $file: string }

/** A scene's stage by what is in the package. What isn't there comes off the stage. */
function stageOf(stage: Scene['stage'], maps: Map<string, FileRef>, images: Set<string>, imageId: (id: string) => string) {
  switch (stage.kind) {
    case 'map': {
      const map = stage.map.source === 'builtin' ? { source: 'builtin', id: stage.map.id } : maps.get(stage.map.id)
      return map ? { kind: 'map', map } : { kind: 'none' }
    }
    case 'image': return images.has(stage.imageId) ? { kind: 'image', imageId: imageId(stage.imageId) } : { kind: 'none' }
    case 'slides': {
      const imageIds = stage.imageIds.filter(id => images.has(id)).map(imageId)
      return imageIds.length ? { kind: 'slides', imageIds } : { kind: 'none' }
    }
    default: return { kind: 'none' }
  }
}

/** The files of a story, and what the author calls each one. An image that couldn't be fetched is left out, with whatever showed it. */
export function storyParts(story: Story, version: string): { parts: PackageParts; titles: Map<string, string> } {
  const { gameSet } = story
  const files = new Map<string, Bytes>()
  const titles = new Map<string, string>()
  const add = (path: string, title: string, bytes: Bytes): FileRef => {
    files.set(path, bytes)
    titles.set(path, title)
    return { $file: path }
  }

  let mythos: FileRef | null = null
  if (story.mythos) {
    const { title, summary, entries } = story.mythos.draft
    mythos = add('content/mythos/mythos-1.json', title, jsonFile({
      gameSet, title, summary, entries: entries.map(e => ({ id: e.id, type: e.type, name: e.name, text: e.text, gmNotes: e.gmNotes })),
    }))
  }

  const maps = new Map(story.maps.map((m, i) => [m.id, add(`content/maps/map-${i + 1}.json`, m.name, jsonFile({
    gameSet: m.gameSet, schemaVersion: m.schemaVersion, name: m.name, size: m.size, width: m.width, height: m.height, objects: m.objects,
    mythos: story.mythos && m.mythosId === story.mythos.id ? mythos : null,
  }))]))

  const adventures = new Map(story.adventures.map(({ id, draft: a, images, portraits }, i) => {
    const own = `adventure-${i + 1}`
    const media = (name: string, title: string, bytes: Bytes) => add(`media/${own}-${name}.${imageEnding(bytes)}`, title, bytes)
    // An image's stored id names it in the account, so each gets one of the package's.
    const newId = (imageId: string) => `image-${images.findIndex(x => x.id === imageId) + 1}`
    const packed = images.flatMap(x => (x.bytes ? [{ from: x.id, id: newId(x.id), name: x.name, file: media(newId(x.id), x.name, x.bytes) }] : []))
    const here = new Set(packed.map(x => x.from))
    const cast = (list: StoryPortrait['list']) => a[list].map((entry, k) => {
      const portrait = portraits.find(p => p.list === list && p.id === entry.id)?.bytes
      return portrait ? { ...entry, portrait: media(`${list}-${k + 1}`, entry.name, portrait) } : entry
    })
    return [id, add(`content/adventures/${own}.json`, a.title, jsonFile({
      gameSet: a.gameSet, title: a.title, summary: a.summary, levelMin: a.levelMin, levelMax: a.levelMax, hooks: a.hooks,
      scenes: a.scenes.map(s => ({ ...s, stage: stageOf(s.stage, maps, here, newId) })),
      enemies: cast('enemies'), npcs: cast('npcs'),
      ...(a.counters && { counters: a.counters }), ...(a.prompts && { prompts: a.prompts }),
      images: packed.map(({ id: imageId, name, file }) => ({ id: imageId, name, file })),
    }))] as const
  }))

  story.sagas.forEach((s, i) => add(`content/sagas/saga-${i + 1}.json`, s.title, jsonFile({
    gameSet, title: s.title, summary: s.summary, mythos: s.inMythos ? mythos : null,
    adventures: s.adventures.map(ref => (ref.source === 'builtin' ? { source: 'builtin', id: ref.id } : adventures.get(ref.id))).filter(Boolean),
  })))

  return { parts: { kind: 'story', name: story.name, gameSet: { id: gameSet, version }, files }, titles }
}

/** The name of the downloaded file: the story's own, without what a computer won't take in one. */
export const fileName = (story: Pick<Story, 'name'>) => `${story.name.replace(/[\\/:*?"<>|\p{Cc}\s]+/gu, ' ').trim() || 'story'}.zip`
