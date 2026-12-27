// Exporting a Mythos, a Saga or an adventure (VTTER-324): reads everything it leads to and makes the package. It only calls the
// author's own routes, which answer 404 for anyone else's, so nobody can export what a friend shared with them. The images
// come through the same short-lived links the editor shows them by.
import type { Bytes } from '../../tools/importer/src/package/package.ts'
import { PackageError, writePackage } from '../../tools/importer/src/package/package.ts'
import { adventuresApi, ApiError, mapsApi, mythosApi, sagasApi } from './api/client.ts'
import type { SagaEntry } from './api/types.ts'
import { castPortraitApi } from './characters/portrait.ts'
import { draftOf, stageImageIds } from './engine/adventure.ts'
import type { MapDoc } from './engine/mapModel.ts'
import { editingOf } from './engine/mythos.ts'
import { versionOf } from './engine/about.ts'
import { imageEnding, storyParts, type Story, type StoryAdventure } from './engine/storyPackage.ts'
import { sceneImageApi } from './sceneImages.ts'

export interface StoryStart { kind: 'mythos' | 'saga' | 'adventure'; id: string }

/** What it gives, or null when it was deleted. */
async function unlessGone<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

/** An image's bytes, or null when they can't be had. A page may have the picture cached in a way a script can't read, so never from the cache. */
async function imageBytes(url: string | undefined, signal: AbortSignal): Promise<Bytes | null> {
  if (!url) return null
  try {
    const res = await fetch(url, { cache: 'no-store', signal })
    if (!res.ok) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    return imageEnding(bytes) ? bytes : null
  } catch {
    signal.throwIfAborted()
    return null
  }
}

/** One adventure with its images and portraits, or null when it was deleted. */
async function readAdventure(id: string, signal: AbortSignal): Promise<StoryAdventure | null> {
  const saved = await unlessGone(adventuresApi.get(id))
  if (!saved) return null
  const draft = draftOf(saved)
  const [images, portraits] = await Promise.all([sceneImageApi.list(id), castPortraitApi.urls(id)])
  // A scene can't name an image that was removed, but if one ever does, the author hears of it.
  const known = new Set(images.map(x => x.id))
  const lost = [...new Set(draft.scenes.flatMap(s => stageImageIds(s)))].filter(x => !known.has(x))
  const cast = (['enemies', 'npcs'] as const).flatMap(list => draft[list].map(x => ({ list, id: x.id, name: x.name, url: portraits[`${list}/${x.id}`] })))
  return {
    id, draft,
    images: await Promise.all([...images, ...lost.map(x => ({ id: x, name: 'no longer there', url: undefined }))]
      .map(async x => ({ id: x.id, name: x.name, bytes: await imageBytes(x.url, signal) }))),
    portraits: await Promise.all(cast.filter(x => x.url).map(async ({ url, ...x }) => ({ ...x, bytes: await imageBytes(url, signal) }))),
  }
}

type SagaRead = { title: string; summary: string; mythosId: string | null; adventures: SagaEntry[] }

/**
 * Reads everything an export holds. One adventure at a time, because the API's request limit is shared with everyone playing.
 * `onStep` says what is loading.
 */
export async function gatherStory(start: StoryStart, signal: AbortSignal, onStep: (step: string) => void = () => {}): Promise<Story> {
  const leftOut: string[] = []
  let about: Pick<Story, 'name' | 'gameSet'> | null = null
  let mythos: Story['mythos'] = null
  let sagas: SagaRead[] = []
  let wanted: { id: string; title: string }[] = []

  const readMythos = async (id: string) => {
    const m = await mythosApi.get(id)
    return { id, draft: editingOf(m) }
  }
  if (start.kind === 'mythos') {
    const [world, shelf] = await Promise.all([readMythos(start.id), sagasApi.shelf()])
    mythos = world
    about = { name: world.draft.title, gameSet: world.draft.gameSet }
    sagas = shelf.sagas.filter(s => s.mythosId === start.id).sort((a, b) => a.title.localeCompare(b.title))
  } else if (start.kind === 'saga') {
    const saga = await sagasApi.get(start.id)
    about = { name: saga.title, gameSet: saga.gameSet }
    sagas = [saga]
    if (saga.mythosId) {
      mythos = await unlessGone(readMythos(saga.mythosId))
      if (!mythos) leftOut.push(`The Mythos of “${saga.title}”`)
    }
  } else wanted = [{ id: start.id, title: '' }]

  for (const s of sagas) {
    s.adventures.forEach((e, i) => {
      if (e.missing) leftOut.push(`Adventure ${i + 1} of “${s.title}”`)
      else if (e.source === 'own' && !wanted.some(w => w.id === e.id)) wanted.push({ id: e.id, title: e.title })
    })
  }

  const adventures: StoryAdventure[] = []
  for (const [i, { id, title }] of wanted.entries()) {
    signal.throwIfAborted()
    onStep(wanted.length === 1 ? 'Loading the adventure…' : `Loading adventure ${i + 1} of ${wanted.length}…`)
    const a = await readAdventure(id, signal)
    if (a) adventures.push(a)
    else if (start.kind === 'adventure') throw new Error('This adventure was deleted, so there is nothing to export.')
    else leftOut.push(`The adventure “${title}”`)
  }
  if (!about) about = { name: adventures[0].draft.title, gameSet: adventures[0].draft.gameSet }

  const maps = new Map<string, MapDoc | null>()
  for (const { draft } of adventures) {
    for (const s of draft.scenes) {
      if (s.stage.kind !== 'map' || s.stage.map.source !== 'own') continue
      const { id } = s.stage.map
      signal.throwIfAborted()
      if (!maps.has(id)) {
        onStep('Loading the maps…')
        maps.set(id, await unlessGone(mapsApi.get(id)))
      }
      if (!maps.get(id)) leftOut.push(`The map of the scene “${s.title}” in “${draft.title}”`)
    }
  }

  const own = new Set(adventures.map(a => a.id))
  return {
    ...about, mythos, adventures, leftOut,
    sagas: sagas.map(s => ({
      title: s.title, summary: s.summary, inMythos: mythos !== null && s.mythosId === mythos.id,
      adventures: s.adventures.filter(e => !e.missing && (e.source === 'builtin' || own.has(e.id))).map(e => ({ source: e.source, id: e.id })),
    })),
    maps: [...maps.values()].filter(m => m !== null),
  }
}

/** Makes the package. A problem names the thing by its title, since the author never sees the package's own file names. */
export async function packStory(story: Story): Promise<Bytes> {
  const version = versionOf(story.gameSet)
  if (!version) throw new PackageError(['This game has no published version yet, so nothing made for it can be exported.'])
  const { parts, titles } = storyParts(story, version)
  try {
    return await writePackage(parts)
  } catch (e) {
    if (!(e instanceof PackageError)) throw e
    throw new PackageError(e.problems.map(p => {
      const path = p.slice(0, p.indexOf(': '))
      return titles.has(path) ? `“${titles.get(path)}”${p.slice(path.length)}` : p
    }))
  }
}
