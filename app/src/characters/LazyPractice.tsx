// The practice roll a sheet offers on its attacks (VTTER-89), for every page that shows one.
import { lazy, Suspense, type ComponentProps } from 'react'

// Fetched on the first roll: it brings the table engine and the GameSet's fight rules, which nothing else on these pages needs.
const PracticeRoll = lazy(() => import('./PracticeRoll.tsx'))

export default function LazyPractice(props: ComponentProps<typeof PracticeRoll>) {
  return <Suspense fallback={<p className="cs-muted" role="status">Loading the dice…</p>}><PracticeRoll {...props} /></Suspense>
}
