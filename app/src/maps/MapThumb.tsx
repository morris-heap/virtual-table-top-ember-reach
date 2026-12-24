// One of your maps as a picture in a list. It loads by itself, so a slow one never holds up the page (VTTER-340).
import { lazy, Suspense } from 'react'
import { mapsApi } from '../api/client.ts'
import { migrateMap } from '../engine/mapModel.ts'
import { useLoad } from '../useLoad.ts'

// The canvas is big, so it comes only with the pictures.
const MapPicture = lazy(() => import('./MapPicture.tsx'))

export default function MapThumb({ id, updatedAt }: { id: string; updatedAt?: string }) {
  const doc = useLoad(async () => migrateMap(await mapsApi.get(id)), [id, updatedAt])
  return (
    <span className="map-card-picture">
      {doc.state.status === 'ready' && <Suspense fallback={null}><MapPicture map={doc.state.data} /></Suspense>}
    </span>
  )
}
