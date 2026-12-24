// The adventures of one of your Sagas, numbered in the order they are played (VTTER-319). A deleted one keeps its place.
import type { SagaEntry } from './api/types.ts'
import { levelRange } from './engine/adventure.ts'
import { entryKey, isAnyLevel, isMissing } from './engine/saga.ts'
import Link from './Link.tsx'

export default function SagaAdventures({ id, label, adventures, gameSet }: { id?: string; label: string; adventures: SagaEntry[]; gameSet: string }) {
  return (
    <ol id={id} className="saga-adventures" aria-label={label}>
      {adventures.map((a, i) => (
        <li key={entryKey(a)}>
          <span className="home-number" aria-hidden="true">{i + 1}</span>
          {isMissing(a)
            ? <span className="warn-text">Adventure no longer available</span>
            : (
              <>
                <Link to={a.source === 'builtin' ? { name: 'builtIn', slug: a.id } : { name: 'adventure', id: a.id }}>{a.title}</Link>
                <span className="muted">{isAnyLevel(a, gameSet) ? 'Any level' : levelRange(a)}</span>
              </>
            )}
        </li>
      ))}
    </ol>
  )
}
