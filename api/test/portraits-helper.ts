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
  async list(ownerId: string) {
    return Object.fromEntries([...this.objects].filter(k => k.startsWith(`${ownerId}/`)).map(k => [k.slice(ownerId.length + 1), `https://bucket.test/${k}?sig=get`]))
  }
  async delete(ownerId: string, characterId: string) {
    this.objects.delete(`${ownerId}/${characterId}`)
  }
}
