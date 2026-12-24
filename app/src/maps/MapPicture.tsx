// A small, still picture of a map, drawn from the map itself by the same canvas as the editor (VTTER-340). It is
// decoration: nothing in it can be tapped, focused or read out.
import { useMemo } from 'react'
import type { MapDoc } from '../engine/mapModel.ts'
import { paintOf } from '../engine/mapView.ts'
import MapCanvas from './MapCanvas.tsx'

const nothing = () => {}

export default function MapPicture({ map }: { map: MapDoc }) {
  const paint = useMemo(() => paintOf(map), [map])
  return (
    <div className="map-still" aria-hidden="true" inert>
      <MapCanvas whole map={map} mapId={map.id} showGrid={false} paint={paint} selectedId={null} edgeTarget={false} tool="select" onStroke={nothing} onStrokeEnd={nothing} onPick={nothing} />
    </div>
  )
}
