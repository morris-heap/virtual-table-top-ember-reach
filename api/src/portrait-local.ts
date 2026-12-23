// Local-only PortraitStore for `npm run dev` when no PORTRAIT_BUCKET is set (VTTER-55). Images are kept in memory
// and served by the dev server itself, so the upload UI can be tried with no S3 bucket. Never used in the Lambda.
import { castKey, castPrefix, imageKey, imagePrefix } from './cast-portrait.ts'
import { refKey, type CastRef } from './cast.ts'
import { dataUrl, PORTRAIT, portraitKey, type PortraitStore, type PortraitUpload } from './portrait.ts'

export class LocalPortraitStore implements PortraitStore {
  private images = new Map<string, { type: string; bytes: Buffer }>()
  constructor(private base: string) {}

  async uploadUrl(ownerId: string, characterId: string, _upload: PortraitUpload) {
    return `${this.base}/_portraits/${portraitKey(ownerId, characterId)}`
  }
  async downloadUrl(ownerId: string, characterId: string) {
    const key = portraitKey(ownerId, characterId)
    return this.images.has(key) ? `${this.base}/_portraits/${key}` : null
  }
  async read(ownerId: string, characterId: string) {
    const image = this.images.get(portraitKey(ownerId, characterId))
    return image ? dataUrl(image.type, image.bytes) : null
  }
  async list(ownerId: string) {
    const urls: Record<string, string> = {}
    for (const key of this.images.keys()) if (key.startsWith(`${ownerId}/`)) urls[key.slice(ownerId.length + 1)] = `${this.base}/_portraits/${key}`
    return urls
  }
  async delete(ownerId: string, characterId: string) {
    this.images.delete(portraitKey(ownerId, characterId))
  }
  async castUploadUrl(ownerId: string, adventureId: string, ref: CastRef, _upload: PortraitUpload) {
    return `${this.base}/_portraits/${castKey(ownerId, adventureId, ref)}`
  }
  async castUrls(ownerId: string, adventureId: string, refs: CastRef[]) {
    return Object.fromEntries(refs.map(ref => [refKey(ref), castKey(ownerId, adventureId, ref)] as const)
      .filter(([, key]) => this.images.has(key)).map(([ref, key]) => [ref, `${this.base}/_portraits/${key}`]))
  }
  async castDelete(ownerId: string, adventureId: string, refs: CastRef[]) {
    for (const ref of refs) this.images.delete(castKey(ownerId, adventureId, ref))
  }
  async castClear(ownerId: string, adventureId: string) {
    for (const key of [...this.images.keys()]) if (key.startsWith(castPrefix(ownerId, adventureId))) this.images.delete(key)
  }
  async imageUploadUrl(ownerId: string, adventureId: string, imageId: string, _upload: PortraitUpload) {
    return `${this.base}/_portraits/${imageKey(ownerId, adventureId, imageId)}`
  }
  async imageUrls(ownerId: string, adventureId: string, imageIds: string[]) {
    return Object.fromEntries(imageIds.map(id => [id, imageKey(ownerId, adventureId, id)] as const)
      .filter(([, key]) => this.images.has(key)).map(([id, key]) => [id, `${this.base}/_portraits/${key}`]))
  }
  async imageDelete(ownerId: string, adventureId: string, imageId: string) {
    this.images.delete(imageKey(ownerId, adventureId, imageId))
  }
  async imageClear(ownerId: string, adventureId: string) {
    for (const key of [...this.images.keys()]) if (key.startsWith(imagePrefix(ownerId, adventureId))) this.images.delete(key)
  }

  /** The dev server's stand-in for S3. Returns [status, content type, body]. */
  serve(method: string, key: string, type: string, body: Buffer): [number, string, Buffer] {
    if (method === 'PUT') {
      if (!PORTRAIT.contentTypes.includes(type) || body.length < 1 || body.length > PORTRAIT.maxBytes) return [400, 'text/plain', Buffer.from('Rejected')]
      this.images.set(key, { type, bytes: body })
      return [200, 'text/plain', Buffer.alloc(0)]
    }
    const image = this.images.get(key)
    return image ? [200, image.type, image.bytes] : [404, 'text/plain', Buffer.from('Not found')]
  }
}
