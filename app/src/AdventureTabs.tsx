// The tabs across the top of the Adventures section (VTTER-341): your adventures, your Sagas (VTTER-319) and your Mythoi.
import Link from './Link.tsx'

export default function AdventureTabs({ current }: { current: 'adventures' | 'sagas' | 'mythos' }) {
  return (
    <nav className="section-tabs" aria-label="Adventures">
      <Link to={{ name: 'adventures' }} aria-current={current === 'adventures' ? 'page' : undefined}>Adventures</Link>
      <Link to={{ name: 'sagas' }} aria-current={current === 'sagas' ? 'page' : undefined}>Sagas</Link>
      <Link to={{ name: 'mythosList' }} aria-current={current === 'mythos' ? 'page' : undefined}>Mythos</Link>
    </nav>
  )
}
