// Images for an adventure's scenes (VTTER-223, docs/adr/0024-scene-images.md). They sit in the same private bucket as portraits
// and go up the same way, but whole rather than cropped: the app shrinks one until it fits the portrait's size cap.
import app from '../../data/app.json'
import adventureData from '../../data/adventure.json'
import { call } from './api/client.ts'
import { encodeImage, openImage, putImage, tooDetailed, type Upload } from './characters/portrait.ts'

/** The size to draw an image at so its longest side is at most `max`. Never larger than it is. */
export function fitWithin(w: number, h: number, max: number): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) }
}

/** What the author picks an image by: its file's name without the ending. */
export const imageName = (file: string) => file.replace(/\.[^.]*$/, '').trim().slice(0, adventureData.limits.nameMax).trim() || 'Image'

async function shrink(file: File): Promise<Blob> {
  const bitmap = await openImage(file)
  try {
    for (const max of app.sceneImage.maxSides) {
      const canvas = document.createElement('canvas')
      const { w, h } = fitWithin(bitmap.width, bitmap.height, max)
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
      const blob = await encodeImage(canvas)
      if (blob) return blob
    }
  } finally {
    bitmap.close()
  }
  throw tooDetailed()
}

/** One of an adventure's images. No `url` when its upload never arrived. */
export interface StoredImage { id: string; name: string; url?: string }

const path = (adventureId: string) => `/adventures/${encodeURIComponent(adventureId)}/images`

export const sceneImageApi = {
  list: async (adventureId: string) => (await call<{ images: StoredImage[] }>('GET', path(adventureId))).images,
  async upload(adventureId: string, file: File): Promise<void> {
    const blob = await shrink(file)
    const signed = await call<Upload & { image: StoredImage }>('POST', path(adventureId), { contentType: blob.type, size: blob.size, name: imageName(file.name) })
    try {
      await putImage(signed, blob)
    } catch (e) {
      // It is on the adventure's list already, so take it off again. The list shows it if this fails too.
      await sceneImageApi.remove(adventureId, signed.image.id).catch(() => {})
      throw e
    }
  },
  remove: (adventureId: string, id: string) => call<void>('DELETE', `${path(adventureId)}/${encodeURIComponent(id)}`),
}
