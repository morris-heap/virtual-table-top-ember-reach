// S3 implementation of PortraitStore. The bucket is private; access is only through these signed URLs.
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { castKey, castPrefix, imageKey, imagePrefix } from './cast-portrait.ts'
import { refKey, type CastRef } from './cast.ts'
import { DatabaseUnavailable } from './handler.ts'
import { dataUrl, PORTRAIT, portraitKey, type PortraitStore, type PortraitUpload } from './portrait.ts'

export class S3PortraitStore implements PortraitStore {
  constructor(private s3: S3Client, private bucket: string) {}

  async uploadUrl(ownerId: string, characterId: string, upload: PortraitUpload) {
    return this.signPut(portraitKey(ownerId, characterId), upload)
  }

  private signPut(Key: string, { contentType, size }: PortraitUpload) {
    // Content-Type and Content-Length are signed, so the upload must match what the API approved.
    const cmd = new PutObjectCommand({
      Bucket: this.bucket, Key, ContentType: contentType, ContentLength: size,
    })
    return getSignedUrl(this.s3, cmd, {
      expiresIn: PORTRAIT.urlSeconds,
      signableHeaders: new Set(['content-type', 'content-length']),
    })
  }

  async downloadUrl(ownerId: string, characterId: string) {
    const Key = portraitKey(ownerId, characterId)
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key }))
    } catch (err) {
      const e = err as { name?: string; $metadata?: { httpStatusCode?: number } }
      if (e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404) return null
      throw new DatabaseUnavailable()
    }
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key }), { expiresIn: PORTRAIT.urlSeconds })
  }

  async read(ownerId: string, characterId: string) {
    try {
      const out = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: portraitKey(ownerId, characterId) }))
      return out.Body ? dataUrl(out.ContentType, await out.Body.transformToByteArray()) : null
    } catch (err) {
      const e = err as { name?: string; $metadata?: { httpStatusCode?: number } }
      if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) return null
      throw new DatabaseUnavailable()
    }
  }

  async list(ownerId: string) {
    const prefix = `${ownerId}/`
    const out = await this.s3.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, MaxKeys: 200 }))
    const urls: Record<string, string> = {}
    await Promise.all((out.Contents ?? []).map(async ({ Key }) => {
      if (!Key?.startsWith(prefix)) return
      urls[Key.slice(prefix.length)] = await getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key }), { expiresIn: PORTRAIT.urlSeconds })
    }))
    return urls
  }

  async delete(ownerId: string, characterId: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: portraitKey(ownerId, characterId) }))
  }

  async castUploadUrl(ownerId: string, adventureId: string, ref: CastRef, upload: PortraitUpload) {
    return this.signPut(castKey(ownerId, adventureId, ref), upload)
  }

  /** What is in the bucket under one adventure's prefix. An adventure has far fewer images than one page of a listing holds. */
  private async keysUnder(Prefix: string): Promise<string[]> {
    const out = await this.s3.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix }))
    return (out.Contents ?? []).flatMap(o => (o.Key ? [o.Key] : []))
  }

  /** Signed read URLs for those of the named keys that are under the prefix, by name. */
  private async signThose(prefix: string, named: [string, string][]) {
    const urls: Record<string, string> = {}
    if (!named.length) return urls
    const there = new Set(await this.keysUnder(prefix))
    await Promise.all(named.map(async ([name, Key]) => {
      if (there.has(Key)) urls[name] = await getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key }), { expiresIn: PORTRAIT.urlSeconds })
    }))
    return urls
  }

  async castUrls(ownerId: string, adventureId: string, refs: CastRef[]) {
    return this.signThose(castPrefix(ownerId, adventureId), refs.map(ref => [refKey(ref), castKey(ownerId, adventureId, ref)]))
  }

  async castDelete(ownerId: string, adventureId: string, refs: CastRef[]) {
    await this.drop(refs.map(ref => castKey(ownerId, adventureId, ref)))
  }

  async castClear(ownerId: string, adventureId: string) {
    await this.drop(await this.keysUnder(castPrefix(ownerId, adventureId)))
  }

  async imageUploadUrl(ownerId: string, adventureId: string, imageId: string, upload: PortraitUpload) {
    return this.signPut(imageKey(ownerId, adventureId, imageId), upload)
  }

  async imageUrls(ownerId: string, adventureId: string, imageIds: string[]) {
    return this.signThose(imagePrefix(ownerId, adventureId), imageIds.map(id => [id, imageKey(ownerId, adventureId, id)]))
  }

  async imageDelete(ownerId: string, adventureId: string, imageId: string) {
    await this.drop([imageKey(ownerId, adventureId, imageId)])
  }

  async imageClear(ownerId: string, adventureId: string) {
    await this.drop(await this.keysUnder(imagePrefix(ownerId, adventureId)))
  }

  private async drop(keys: string[]) {
    await Promise.all(keys.map(Key => this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key }))))
  }
}
