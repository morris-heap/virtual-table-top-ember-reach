// The images of an adventure in its editor (VTTER-223): upload them here, then put them on a scene's stage. They belong to
// the saved adventure and are kept apart from the draft, so uploading one never saves or loses what is being written.
import { useRef, useState } from 'react'
import type { AdventureDraft } from './api/types.ts'
import { PORTRAIT_ACCEPT } from './characters/portrait.ts'
import { LIMITS, stageImageIds } from './engine/adventure.ts'
import { sceneImageApi } from './sceneImages.ts'
import type { AdventureImages } from './useAdventureImages.ts'

/** A small picture of one image. Its name is always written beside it. */
export function SceneImage({ id, images }: { id: string; images: AdventureImages }) {
  const url = images.list.find(x => x.id === id)?.url
  return url ? <img className="scene-image" src={url} alt="" onError={images.stale} /> : <span className="scene-image" aria-hidden="true" />
}

export default function AdventureImages({ adventureId, images, draft }: { adventureId: string | null; images: AdventureImages; draft: AdventureDraft }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { list } = images
  const room = LIMITS.maxImages - list.length

  async function run(job: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await job() } catch (e) { setError((e as Error).message) } finally { images.reload(); setBusy(false) }
  }
  async function upload(id: string, files: File[]) {
    for (const f of files.slice(0, room)) await sceneImageApi.upload(id, f)
    if (files.length > room) throw new Error(`An adventure holds up to ${LIMITS.maxImages} images, so ${files.length - room} of those were left out.`)
  }

  return (
    <section className="panel" aria-labelledby="images-title">
      <h2 id="images-title">Images</h2>
      <p className="muted">Pictures to put on a scene's stage, one at a time or as a slide deck. Players see one only once you show it in a Game.</p>
      {adventureId === null
        ? <p className="muted">Save the adventure to add images.</p>
        : (
          <>
            {list.length > 0 && (
              <ul className="scene-images">
                {list.map(x => {
                  const at = draft.scenes.flatMap((s, i) => (stageImageIds(s).includes(x.id) ? [i + 1] : []))
                  return (
                    <li key={x.id}>
                      <SceneImage id={x.id} images={images} />
                      <span className="scene-image-name">{x.name}</span>
                      {!x.url && <small className="muted">Its upload didn't finish.</small>}
                      {at.length > 0
                        ? <small className="muted">In scene {at.join(', ')}</small>
                        : <button type="button" className="account-btn" disabled={busy} aria-label={`Remove the image ${x.name}`} onClick={() => void run(() => sceneImageApi.remove(adventureId, x.id))}>Remove</button>}
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="cs-portrait-actions">
              <input ref={input} type="file" hidden multiple accept={PORTRAIT_ACCEPT} aria-label="Images to upload"
                onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) void run(() => upload(adventureId, files)) }} />
              <button type="button" className="account-btn" disabled={busy || room <= 0} onClick={() => input.current?.click()}>{busy ? 'Working…' : 'Upload images'}</button>
              <span className="muted">{list.length} of {LIMITS.maxImages}</span>
              <small className="cs-portrait-note">PNG, JPEG or WebP. Upload only images you have the right to use: their licensing is your responsibility.</small>
            </div>
          </>
        )}
      {(error || images.error) && <p className="notice error" role="alert">{error || images.error}</p>}
    </section>
  )
}
