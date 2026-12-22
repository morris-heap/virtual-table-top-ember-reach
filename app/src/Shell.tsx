// The frame around every signed-in screen: brand (back to Home), the section links and the user menu, then the page.
import type { ReactNode } from 'react'
import AccountBar from './auth/AccountBar.tsx'
import type { Auth } from './auth/useAuth.ts'
import { Logo } from './Landing.tsx'
import Link from './Link.tsx'
import { useRoute } from './nav.ts'
import type { Route } from './router.ts'
import { useUnread } from './useUnread.ts'
import { PRODUCT_NAME } from './product.ts'

type Section = 'home' | 'characters' | 'adventures' | 'friends'

const SECTIONS: { section: Section; label: string; to: string }[] = [
  { section: 'home', label: 'Home', to: '/' },
  { section: 'characters', label: 'Characters', to: '/characters' },
  { section: 'adventures', label: 'Adventures', to: '/adventures' },
  { section: 'friends', label: 'Friends', to: '/friends' },
]

/** Which top-bar link a screen belongs under, if any. */
function sectionOf(route: Route): Section | null {
  switch (route.name) {
    case 'home': case 'game': case 'gameSettings': return 'home'
    case 'characters': case 'character': return 'characters'
    case 'adventures': case 'adventure': case 'builtIn': case 'maps': case 'newMap': case 'map': return 'adventures'
    case 'friends': case 'friendAdventure': case 'chat': return 'friends'
    default: return null
  }
}

function TopNav() {
  const route = useRoute()
  const current = sectionOf(route)
  const unread = useUnread(true, route.name === 'chat' ? route.playerId : undefined)
  return (
    <nav className="topnav" aria-label="Main">
      {SECTIONS.map(s => (
        <Link key={s.section} to={s.to} aria-current={s.section === current ? 'page' : undefined}>
          {s.label}
          {s.section === 'friends' && unread > 0 && <span className="unread-dot" role="img" aria-label="New messages" />}
        </Link>
      ))}
    </nav>
  )
}

/**
 * `wide` for a two-column screen, `full` for the map editor, which needs the whole window. `bar` is for a Game's table
 * (VTTER-259): the page fills the window without scrolling, and this goes in the one-line top bar.
 */
export default function Shell({ auth, wide = false, full = false, bar, children }: { auth: Auth; wide?: boolean; full?: boolean; bar?: ReactNode; children: ReactNode }) {
  return (
    <main className={bar ? 'table' : full ? 'full' : wide ? 'wide' : undefined}>
      <div className="topbar">
        <Link to="/" className="brand" aria-label={`${PRODUCT_NAME} home`}><Logo size={26} /><span>{PRODUCT_NAME}</span></Link>
        {auth.state.status === 'signedIn' && <TopNav />}
        {bar}
        <AccountBar auth={auth} />
      </div>
      {children}
    </main>
  )
}

/** A line shown while a list loads, or with a retry when it didn't. */
export function LoadState({ state, reload, what }: {
  state: { status: 'loading' } | { status: 'error'; message: string }
  reload: () => void
  what: string
}) {
  if (state.status === 'loading') return <p className="muted" role="status">Loading {what}…</p>
  return (
    <p className="notice error" role="alert">
      {state.message} <button type="button" className="link-btn" onClick={reload}>Try again</button>
    </p>
  )
}
