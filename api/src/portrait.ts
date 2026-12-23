// Character portraits (VTTER-55). The image lives in a private S3 bucket under `<ownerId>/<characterId>`; the browser
// sends and fetches it with short-lived signed URLs that this API only hands to the character's owner.
import app from '../../data/app.json'
import type { CastRef } from './cast.ts'
import { ValidationError } from './sheet.ts'

export const PORTRAIT = app.portrait

export interface PortraitUpload {
  contentType: string
  size: number
}

export interface PortraitStore {
  /** A signed PUT URL for exactly this content type and size. */
  uploadUrl(ownerId: string, characterId: string, upload: PortraitUpload): Promise<string>
  /** A signed GET URL, or null if the character has no portrait. */
  downloadUrl(ownerId: string, characterId: string): Promise<string | null>
  /**
   * The image itself as a `data:` address, or null if there is none. For the others at a Game's table (VTTER-233): a signed
   * URL would show them the key, and with it the owner's `sub`.
   */
  read(ownerId: string, characterId: string): Promise<string | null>
  /** Signed read URLs for every character of this owner that has a portrait, keyed by character id. */
  list(ownerId: string): Promise<Record<string, string>>
  delete(ownerId: string, characterId: string): Promise<void>
  /** A signed PUT URL for the portrait of one of the owner's NPCs or foes (VTTER-224, cast-portrait.ts). */
  castUploadUrl(ownerId: string, adventureId: string, ref: CastRef, upload: PortraitUpload): Promise<string>
  /** Signed read URLs for these NPCs and foes, keyed by `refKey`. One with no portrait is absent. */
  castUrls(ownerId: string, adventureId: string, refs: CastRef[]): Promise<Record<string, string>>
  castDelete(ownerId: string, adventureId: string, refs: CastRef[]): Promise<void>
  /** The adventure is gone: every portrait it had goes too. */
  castClear(ownerId: string, adventureId: string): Promise<void>
  /** A signed PUT URL for one of an adventure's scene images (VTTER-223). */
  imageUploadUrl(ownerId: string, adventureId: string, imageId: string, upload: PortraitUpload): Promise<string>
  /** Signed read URLs by image id. One that never arrived is absent. */
  imageUrls(ownerId: string, adventureId: string, imageIds: string[]): Promise<Record<string, string>>
  imageDelete(ownerId: string, adventureId: string, imageId: string): Promise<void>
  /** The adventure is gone: every scene image it had goes too. */
  imageClear(ownerId: string, adventureId: string): Promise<void>
}

/** An image as a `data:` address, or null for a type the app never stores. */
export const dataUrl = (contentType: string | undefined, bytes: Uint8Array): string | null =>
  (contentType && PORTRAIT.contentTypes.includes(contentType) ? `data:${contentType};base64,${Buffer.from(bytes).toString('base64')}` : null)

/** The S3 key. The owner id comes from the verified token, so no one can name another player's prefix. */
export function portraitKey(ownerId: string, characterId: string): string {
  return `${ownerId}/${characterId}`
}

export function parsePortraitUpload(body: unknown): PortraitUpload {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ValidationError('body must be an object')
  const { contentType, size } = body as Record<string, unknown>
  if (typeof contentType !== 'string' || !PORTRAIT.contentTypes.includes(contentType)) {
    throw new ValidationError(`contentType must be one of ${PORTRAIT.contentTypes.join(', ')}`)
  }
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > PORTRAIT.maxBytes) {
    throw new ValidationError(`size must be a whole number of bytes, 1 to ${PORTRAIT.maxBytes}`)
  }
  return { contentType, size }
}
