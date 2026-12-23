import { castKey, castPrefix, imageKey, imagePrefix } from '../src/cast-portrait.ts'
import { refKey, type CastRef } from '../src/cast.ts'
import type { PortraitStore, PortraitUpload } from '../src/portrait.ts'

/** In-memory PortraitStore. `urls` records what was signed, so tests can check keys and sizes. */
export class MemoryPortraits implements PortraitStore {
  objects = new Set<string>()
  uploads: Array<{ ownerId: string; characterId: string } & PortraitUpload> = []
  async uploadUrl(ownerId: string, characterId: string, upload: PortraitUpload) {
    this.uploads.push({ ownerId, characterId, ...upload })
    this.objects.add(`${ownerId}/${characterId}`)
    return `https://bucket.test/${ownerId}/${characterId}?sig=put`
  }
  async downloadUrl(ownerId: string, characterId: string) {
    return this.objects.has(`${ownerId}/${characterId}`) ? `https://bucket.test/${ownerId}/${characterId}?sig=get` : null
  }
  async read(ownerId: string, characterId: string) {
    return this.objects.has(`${ownerId}/${characterId}`) ? 'data:image/webp;base64,aW1hZ2U=' : null
  }
  async list(ownerId: string) {
    return Object.fromEntries([...this.objects].filter(k => k.startsWith(`${ownerId}/`)).map(k => [k.slice(ownerId.length + 1), `https://bucket.test/${k}?sig=get`]))
  }
  async delete(ownerId: string, characterId: string) {
    this.objects.delete(`${ownerId}/${characterId}`)
  }
  async castUploadUrl(ownerId: string, adventureId: string, ref: CastRef, upload: PortraitUpload) {
    const key = castKey(ownerId, adventureId, ref)
    this.uploads.push({ ownerId, characterId: refKey(ref), ...upload })
    this.objects.add(key)
    return `https://bucket.test/${key}?sig=put`
  }
  async castUrls(ownerId: string, adventureId: string, refs: CastRef[]) {
    return Object.fromEntries(refs.map(r => [refKey(r), castKey(ownerId, adventureId, r)] as const)
      .filter(([, key]) => this.objects.has(key)).map(([r, key]) => [r, `https://bucket.test/${key}?sig=get`]))
  }
  async castDelete(ownerId: string, adventureId: string, refs: CastRef[]) {
    for (const r of refs) this.objects.delete(castKey(ownerId, adventureId, r))
  }
  async castClear(ownerId: string, adventureId: string) {
    for (const k of [...this.objects]) if (k.startsWith(castPrefix(ownerId, adventureId))) this.objects.delete(k)
  }
  async imageUploadUrl(ownerId: string, adventureId: string, imageId: string, upload: PortraitUpload) {
    const key = imageKey(ownerId, adventureId, imageId)
    this.uploads.push({ ownerId, characterId: imageId, ...upload })
    this.objects.add(key)
    return `https://bucket.test/${key}?sig=put`
  }
  async imageUrls(ownerId: string, adventureId: string, imageIds: string[]) {
    return Object.fromEntries(imageIds.map(id => [id, imageKey(ownerId, adventureId, id)] as const)
      .filter(([, key]) => this.objects.has(key)).map(([id, key]) => [id, `https://bucket.test/${key}?sig=get`]))
  }
  async imageDelete(ownerId: string, adventureId: string, imageId: string) {
    this.objects.delete(imageKey(ownerId, adventureId, imageId))
  }
  async imageClear(ownerId: string, adventureId: string) {
    for (const k of [...this.objects]) if (k.startsWith(imagePrefix(ownerId, adventureId))) this.objects.delete(k)
  }
}
