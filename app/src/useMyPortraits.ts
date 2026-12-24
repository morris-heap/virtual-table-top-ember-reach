// The pictures of your own characters, for the lists that show them (VTTER-227).
import { portraitApi } from './characters/portrait.ts'
import { useLoad } from './useLoad.ts'

/** Your portraits keyed by character id, in one request. Empty when signed out or if it fails: a list never needs them. */
export function useMyPortraits(): Record<string, string> {
  const loaded = useLoad(() => portraitApi.urls().catch(() => ({}) as Record<string, string>))
  return loaded.state.status === 'ready' ? loaded.state.data : {}
}
