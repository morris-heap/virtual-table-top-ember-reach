// The map on a Game's stage (VTTER-222), read-only. Lazy-loaded from the Game page so the canvas code stays out of the
// main bundle. The API decides what this member may see: the GM gets the whole map, everyone else the player view
// (playerViewOfMap), so nothing here filters anything.
import { useMemo } from 'react'
import { gamesApi } from '../api/client.ts'
import { paintOf } from '../engine/mapView.ts'
import { LoadState } from '../Shell.tsx'
import { useLoad } from '../useLoad.ts'
import MapCanvas from './MapCanvas.tsx'

const noop = () => {}

/** `rev` is the change number that last set the stage: a new one reads the map again, so the stage follows the GM. */
export default function StageMap({ gameId, rev }: { gameId: string; rev: number }) {
  const map = useLoad(() => gamesApi.stageMap(gameId), [gameId, rev])
  const doc = map.state.status === 'ready' ? map.state.data : null
  const paint = useMemo(() => (doc ? paintOf(doc) : null), [doc])
  if (map.state.status !== 'ready') return <LoadState state={map.state} reload={map.reload} what="the map" />
  if (!doc || !paint) return null
  return (
    <figure className="stage-map">
      <MapCanvas map={doc} mapId={doc.id} showGrid={false} paint={paint} selectedId={null} edgeTarget={false} tool="select"
        onStroke={noop} onStrokeEnd={noop} onPick={noop} />
      <figcaption className="muted">{doc.name}</figcaption>
    </figure>
  )
}
