// The images of an adventure, for its editor (VTTER-223). Read apart from the draft, so an upload never touches what is
// being written. What was read stays while it is read again, so no picture blinks.
import { useCallback, useEffect, useRef, useState } from 'react'
import { sceneImageApi, type StoredImage } from './sceneImages.ts'

const RETRY_MS = 60_000

export interface AdventureImages {
  list: StoredImage[]
  /** False until they have been read once. */
  loaded: boolean
  error: string
  reload(): void
  /** An image didn't load: its link may have run out, so ask for new ones. Not more than once a minute. */
  stale(): void
}

export function useAdventureImages(adventureId: string | null): AdventureImages {
  const [found, setFound] = useState<Pick<AdventureImages, 'list' | 'loaded' | 'error'>>({ list: [], loaded: false, error: '' })
  const [attempt, setAttempt] = useState(0)
  const readAt = useRef(0)

  useEffect(() => {
    if (adventureId === null) return
    let on = true
    readAt.current = Date.now()
    sceneImageApi.list(adventureId).then(
      list => { if (on) setFound({ list, loaded: true, error: '' }) },
      (e: Error) => { if (on) setFound(was => ({ ...was, error: e.message })) },
    )
    return () => { on = false }
  }, [adventureId, attempt])

  const reload = useCallback(() => setAttempt(n => n + 1), [])
  const stale = useCallback(() => { if (Date.now() - readAt.current >= RETRY_MS) reload() }, [reload])
  return { ...found, reload, stale }
}
