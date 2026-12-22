// Portraits of an adventure's NPCs and foes (VTTER-224, ADR 0022). They share the private bucket with character portraits
// (portrait.ts), but a table's players are sent signed links to them, and a signed link shows its key. So the key is a
// one-way digest: nobody can read the author's Cognito id, the adventure's id or an entry's id from one.
import { createHash } from 'node:crypto'
import type { AdventureRecord } from './adventure.ts'
import type { BuiltInAdventure } from './built-in.ts'
import type { CastList, CastRef } from './cast.ts'

const digest = (...parts: string[]) => createHash('sha256').update(parts.join('/')).digest('hex').slice(0, 32)

/** Where all of one adventure's portraits are. No Cognito id starts with `cast/`, so a character's portrait is never among them. */
export const castPrefix = (ownerId: string, adventureId: string) => `cast/${digest(ownerId, adventureId)}/`

/** The S3 key. The owner id comes from the verified token (or the Game's GM), never from a request. */
export const castKey = (ownerId: string, adventureId: string, ref: CastRef) =>
  castPrefix(ownerId, adventureId) + digest(ownerId, adventureId, ref.list, ref.id)

/** Where all of one adventure's scene images are (VTTER-223, ADR 0024): the same one-way keys, apart from its portraits. */
export const imagePrefix = (ownerId: string, adventureId: string) => `scene/${digest(ownerId, adventureId)}/`
export const imageKey = (ownerId: string, adventureId: string, imageId: string) =>
  imagePrefix(ownerId, adventureId) + digest(ownerId, adventureId, 'images', imageId)

const FILE = /^[a-z0-9][a-z0-9-]{0,60}\.(webp|jpg|png)$/

/**
 * A built-in adventure's portrait: an entry names a file with `portrait`, which ships with the app in
 * app/public/portraits/<adventure id>/. The path is relative to the app's own address.
 */
export function builtInPortrait(a: Pick<BuiltInAdventure, 'id' | CastList>, ref: CastRef): string | null {
  const entry = a[ref.list].find(x => x.id === ref.id) as { portrait?: unknown } | undefined
  return typeof entry?.portrait === 'string' && FILE.test(entry.portrait) ? `portraits/${a.id}/${entry.portrait}` : null
}

/**
 * A built-in adventure's scene image: its `images` name each one's `file`, which ships with the app in
 * app/public/scenes/<adventure id>/. The path is relative to the app's own address.
 */
export function builtInImage(a: Pick<BuiltInAdventure, 'id' | 'images'>, imageId: string): string | null {
  const file = a.images?.find(x => x.id === imageId)?.file
  return typeof file === 'string' && FILE.test(file) ? `scenes/${a.id}/${file}` : null
}

/** A Game's adventure, and whose it is. */
export type GameAdventure = { source: 'own'; adventure: AdventureRecord } | { source: 'builtin'; adventure: BuiltInAdventure }

/**
 * What a member knows an NPC in the scene by: the same for everyone at the table, and never the adventure's own id for
 * them, which can give a secret away.
 */
export const personKey = (runId: string, npcId: string) => digest(runId, npcId).slice(0, 12)
