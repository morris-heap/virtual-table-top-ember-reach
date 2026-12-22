// The face of an NPC or foe (VTTER-224): their portrait, or their initials on a colour when there is none or it won't load.
import { useState } from 'react'
import { initials, TONES } from './engine/pieces.ts'
import { portraitSrc } from './portraitSrc.ts'

export default function CastFace({ name, url, tone = 'other', large = false, onStale }: {
  name: string; url?: string; tone?: string; large?: boolean; onStale?: () => void
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const size = large ? 'cast-face large' : 'cast-face'
  // The name is always written beside it, so the picture says nothing more to a screen reader.
  if (url && failed !== url) return <img className={size} src={portraitSrc(url)} alt="" onError={() => { setFailed(url); onStale?.() }} />
  return <span className={size} style={{ background: TONES[tone] ?? TONES.other }} aria-hidden="true">{initials(name || '?')}</span>
}
