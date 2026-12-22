// The image on a Game's stage (VTTER-223). The API gives a member a link only to the one they may see now, so a player has
// none until the GM shows it. The GM sees it first, and shows it, hides it and steps through a slide deck from here.
import { useCallback, useEffect, useRef, useState } from 'react'
import { gamesApi } from './api/client.ts'
import type { LiveChange, LiveView } from './api/types.ts'
import { portraitSrc } from './portraitSrc.ts'

const RETRY_MS = 60_000

export default function StageImage({ gameId, rev, slides, solo, change, busy }: {
  gameId: string
  /** The change number that last changed what the players see: a new one asks for the link again, and so does the GM's step. */
  rev: number
  /** Only the GM's view has these. */
  slides?: LiveView['stage']['slides']
  solo: boolean
  change: (c: LiveChange) => Promise<boolean>
  busy: boolean
}) {
  // The last image stays up while the next is read, so the stage never blinks.
  const [url, setUrl] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const readAt = useRef(0)
  // A step shows at once, but the API gives out the new slide only once it has saved the step, so wait for that.
  const [at, setAt] = useState(slides?.at)
  if (!busy && at !== slides?.at) setAt(slides?.at)

  useEffect(() => {
    let on = true
    readAt.current = Date.now()
    gamesApi.stageImage(gameId).then(
      r => { if (on) { setUrl(r.url); setMissing(false) } },
      () => { if (on) { setUrl(null); setMissing(true) } },
    )
    return () => { on = false }
  }, [gameId, rev, at, attempt])

  /** It didn't load: its link may have run out, so ask for a new one, but not over and over. */
  const failed = useCallback(() => {
    if (Date.now() - readAt.current >= RETRY_MS) setAttempt(n => n + 1)
    else { setUrl(null); setMissing(true) }
  }, [])

  return (
    <>
      {url
        ? <img className="stage-image" src={portraitSrc(url)} alt={slides && slides.count > 1 ? `Slide ${slides.at + 1} on the stage` : 'The image on the stage'} onError={failed} />
        : <p className="stage-empty muted">{missing ? "The image isn't available." : 'Loading the image…'}</p>}
      {slides && (slides.count > 1 || !solo) && (
        <div className="stage-slides" role="group" aria-label="The scene's images">
          {slides.count > 1 && (
            <>
              <button type="button" className="account-btn" aria-label="Previous slide" disabled={busy || slides.at === 0} onClick={() => void change({ slide: { at: slides.at - 1 } })}>‹</button>
              <span>{slides.at + 1} of {slides.count}</span>
              <button type="button" className="account-btn" aria-label="Next slide" disabled={busy || slides.at === slides.count - 1} onClick={() => void change({ slide: { at: slides.at + 1 } })}>›</button>
            </>
          )}
          {!solo && (
            <>
              <button type="button" className="account-btn" disabled={busy} onClick={() => void change({ slide: { shown: !slides.shown } })}>{slides.shown ? 'Hide from players' : 'Show to players'}</button>
              <span className="muted" role="status">{slides.shown ? 'Everyone sees it' : 'Only you see it'}</span>
            </>
          )}
        </div>
      )}
    </>
  )
}
