// Character portraits (VTTER-55, docs/adr/0003-backend-dynamodb-lambda.md). The image sits in a private bucket: the API
// hands this player short-lived signed URLs, so there is never a public link to keep or to leak. The app shrinks
// every image to the size in data/app.json before it is sent.
import app from '../../../data/app.json'
import { call } from '../api/client.ts'
import { ApiError } from '../api/request.ts'

const P = app.portrait

export const PORTRAIT_ACCEPT = P.sourceTypes.join(',')

/** What is wrong with a chosen file before it is read, or null if it is fine. */
export function portraitFileError(file: { type: string; size: number }): string | null {
  if (!P.sourceTypes.includes(file.type)) return 'Use a PNG, JPEG or WebP image.'
  if (file.size < 1) return 'That file is empty.'
  if (file.size > P.sourceMaxBytes) return `That image is ${(file.size / 1048576).toFixed(1)} MB. The most is ${P.sourceMaxBytes / 1048576} MB.`
  return null
}

/** The part of a source image to keep so it fills the frame with no stretching: a centred crop of the frame's shape. */
export function coverCrop(srcW: number, srcH: number, frameW: number, frameH: number) {
  const scale = Math.max(frameW / srcW, frameH / srcH)
  const w = Math.min(srcW, Math.round(frameW / scale))
  const h = Math.min(srcH, Math.round(frameH / scale))
  return { x: Math.floor((srcW - w) / 2), y: Math.floor((srcH - h) / 2), w, h }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
}

/** Opens a chosen image, or says what is wrong with it. */
export async function openImage(file: File): Promise<ImageBitmap> {
  const bad = portraitFileError(file)
  if (bad) throw new ApiError(bad, 400)
  try { return await createImageBitmap(file) } catch { throw new ApiError('That file is not an image this browser can open.', 400) }
}

/** Encodes as WebP (JPEG where the browser cannot) at the best quality under the size limit, or null when none fits. */
export async function encodeImage(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const type of P.contentTypes) {
    for (const quality of [0.9, 0.8, 0.7, 0.55, 0.4]) {
      const blob = await toBlob(canvas, type, quality)
      if (!blob || blob.type !== type) break // this browser cannot encode that type: try the next
      if (blob.size <= P.maxBytes) return blob
    }
  }
  return null
}

export const tooDetailed = () => new ApiError('That image could not be made small enough. Try a simpler one.', 400)

/** The sizes to try for a source whose crop is `cropH` high, largest first: none enlarges it, but the last is always there. */
export const portraitSizes = (cropH: number, heights: readonly number[]) =>
  heights.filter((h, i) => h <= cropH || i === heights.length - 1).map(h => ({ width: Math.round(h * P.width / P.height), height: h }))

/** Crops to the portrait frame, scales down, and encodes under the size limit, at the first of these heights that fits. */
export async function resizePortrait(file: File, heights: readonly number[] = [P.height]): Promise<Blob> {
  const bitmap = await openImage(file)
  const canvas = document.createElement('canvas')
  const crop = coverCrop(bitmap.width, bitmap.height, P.width, P.height)
  try {
    for (const { width, height } of portraitSizes(crop.h, heights)) {
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(bitmap, crop.x, crop.y, crop.w, crop.h, 0, 0, width, height)
      const blob = await encodeImage(canvas)
      if (blob) return blob
    }
  } finally { bitmap.close() }
  throw tooDetailed()
}

/** Shrinks an image and sends it to the store, through the signed URL the API gives for it at `path`. */
async function send(path: string, file: File, heights?: readonly number[]): Promise<void> {
  const image = await resizePortrait(file, heights)
  await putImage(await call<Upload>('POST', path, { contentType: image.type, size: image.size }), image)
}

/** Sends an image to the store, through the signed URL the API gave for it. */
export async function putImage(signed: Upload, image: Blob): Promise<void> {
  let res: Response
  // The browser sets Content-Length itself, from the body.
  try { res = await fetch(signed.url, { method: 'PUT', headers: { 'Content-Type': image.type }, body: image }) }
  catch { throw new ApiError('Cannot reach the image store. Check your connection.', 0) }
  if (!res.ok) throw new ApiError(`The image was not saved (${res.status}). Try again.`, res.status)
}

export interface Upload { url: string; headers: Record<string, string> }

export const portraitApi = {
  /** A signed read URL, or null when the character has no portrait. */
  async url(characterId: string): Promise<string | null> {
    try {
      return (await call<{ url: string }>('GET', `/characters/${encodeURIComponent(characterId)}/portrait`)).url
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },
  /** Signed read URLs for all of your characters that have one, keyed by character id (for the character lists). */
  async urls(): Promise<Record<string, string>> {
    return (await call<{ portraits: Record<string, string> }>('GET', '/portraits')).portraits
  },
  upload: (characterId: string, file: File) => send(`/characters/${encodeURIComponent(characterId)}/portrait`, file),
  remove: (characterId: string) => call<void>('DELETE', `/characters/${encodeURIComponent(characterId)}/portrait`),
}

/** The adventure's two lists whose entries can have a portrait. */
export type CastList = import('../../../api/src/cast.ts').CastList

/** Portraits of the NPCs and foes in one of your adventures (VTTER-224). */
export const castPortraitApi = {
  /** Signed read URLs for those that have one, keyed `<list>/<id>`. */
  urls: async (adventureId: string) =>
    (await call<{ portraits: Record<string, string> }>('GET', `/adventures/${encodeURIComponent(adventureId)}/portraits`)).portraits,
  upload: (adventureId: string, list: CastList, id: string, file: File) => send(castPath(adventureId, list, id), file, app.castPortrait.heights),
  remove: (adventureId: string, list: CastList, id: string) => call<void>('DELETE', castPath(adventureId, list, id)),
}
const castPath = (adventureId: string, list: CastList, id: string) =>
  `/adventures/${encodeURIComponent(adventureId)}/portraits/${list}/${encodeURIComponent(id)}`
