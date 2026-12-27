// The portrait of one NPC or foe in the adventure editor (VTTER-224): upload, replace or remove. It goes with the saved
// adventure, so an NPC or foe added since the last save gets one once the adventure is saved.
import { useRef, useState } from 'react'
import CastFace from './CastFace.tsx'
import { castPortraitApi, PORTRAIT_ACCEPT, type CastList } from './characters/portrait.ts'

export default function CastPortrait({ adventureId, list, id, label, name, url, saved, onChange }: {
  adventureId: string | null; list: CastList; id: string
  /** What the editor calls the entry ("NPC 1"), so each button names whose it is. */
  label: string
  name: string; url?: string; saved: boolean; onChange: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function run(job: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await job(); onChange() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="cast-portrait">
      <CastFace name={name} url={url} tone={list === 'enemies' ? 'hostile' : 'other'} size="large" />
      {adventureId === null || !saved
        ? <small className="muted">Save the adventure to add a portrait.</small>
        : (
          <div className="cs-portrait-actions">
            <input ref={input} type="file" hidden accept={PORTRAIT_ACCEPT} aria-label={`${label} portrait image`}
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(() => castPortraitApi.upload(adventureId, list, id, f)) }} />
            <button type="button" className="account-btn" disabled={busy} aria-label={`${url ? 'Replace' : 'Upload'} the portrait of ${label}`} onClick={() => input.current?.click()}>
              {busy ? 'Working…' : url ? 'Replace portrait' : 'Upload portrait'}
            </button>
            {url && (
              <button type="button" className="account-btn danger" disabled={busy} aria-label={`Remove the portrait of ${label}`}
                onClick={() => void run(() => castPortraitApi.remove(adventureId, list, id))}>
                Remove
              </button>
            )}
            <small className="cs-portrait-note">Any PNG, JPEG or WebP you have the right to use. Players see it only once you show it in a Game.</small>
          </div>
        )}
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
  )
}
