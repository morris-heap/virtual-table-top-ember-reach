// The frame around every signed-in screen: the name at the top left (GameSwitcher.tsx), the section links and the user menu, then the page.
import type { ReactNode } from 'react'
import AccountBar from './auth/AccountBar.tsx'
import type { Auth } from './auth/useAuth.ts'
import { aboutOf, lookCss } from './engine/about.ts'
import { libraryPath, shelfOf } from './engine/books.ts'
import { gameSets } from './engine/gameSets.ts'
import { useGame } from './gameContext.ts'
import GameSwitcher from './GameSwitcher.tsx'
import Link from './Link.tsx'
import RulesProvider from './RulesDialog.tsx'
import { useRoute } from './nav.ts'
import type { Route } from './router.ts'
import { useUnread } from './useUnread.ts'

type Section = 'home' | 'characters' | 'adventures' | 'maps' | 'library' | 'friends'

/** The menu, in order. Maps is there while some GameSet has map rules (VTTER-340), and Library while the GameSet in hand has a book (VTTER-349). */
const sections = (gameSet: string, current: string): { section: Section; label: string; to: string }[] => [
  { section: 'home', label: 'Home', to: '/' },
  { section: 'characters', label: 'Characters', to: '/characters' },
  { section: 'adventures', label: 'Adventures', to: '/adventures' },
  ...(gameSets().length ? [{ section: 'maps' as const, label: 'Maps', to: '/maps' }] : []),
  ...(shelfOf(gameSet) ? [{ section: 'library' as const, label: 'Library', to: libraryPath(gameSet, current) }] : []),
  { section: 'friends', label: 'Friends', to: '/friends' },
]

/** Which top-bar link a screen belongs under, if any. */
function sectionOf(route: Route): Section | null {
  switch (route.name) {
    case 'home': case 'game': case 'gameSettings': return 'home'
    case 'characters': case 'character': return 'characters'
    case 'adventures': case 'adventure': case 'builtIn': case 'saga': case 'sagas': case 'mythos': case 'mythosEdit': case 'mythosList': return 'adventures'
    case 'maps': case 'newMap': case 'map': return 'maps'
    case 'library': return 'library'
    case 'friends': case 'friendAdventure': case 'friendSaga': case 'friendMythos': case 'chat': return 'friends'
    default: return null
  }
}

/** Stands in for the word Friends on a phone, where the menu has no room for it. */
const FriendsIcon = () => (
  <svg className="topnav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.2.8 3.5 2.8 3.5 5.4" />
  </svg>
)

function TopNav({ gameSet, picked }: { gameSet: string; picked: string }) {
  const route = useRoute()
  const current = sectionOf(route)
  const unread = useUnread(true, route.name === 'chat' ? route.playerId : undefined)
  return (
    <nav className="topnav" aria-label="Main">
      {sections(gameSet, picked).map(s => (
        <Link key={s.section} to={s.to} className={s.section === 'friends' ? 'topnav-friends' : undefined} aria-current={s.section === current ? 'page' : undefined}>
          {s.section === 'friends' && <FriendsIcon />}
          <span className="topnav-word">{s.label}</span>
          {s.section === 'friends' && unread > 0 && <span className="unread-dot" role="img" aria-label="New messages" />}
        </Link>
      ))}
    </nav>
  )
}

/**
 * `wide` for a two-column screen, `full` for the map editor, which needs the whole window. `bar` is for a Game's table
 * (VTTER-259): the page fills the window without scrolling, and this goes in the one-line top bar.
 * `gameSet` is the one the page belongs to: it has that game's colours, and its Library opens on that game's books. Leave
 * it out for a page of the game being looked at (VTTER-343). A Rules button or link on the page opens that game's rulebook (VTTER-316).
 */
export default function Shell({ auth, wide = false, full = false, bar, gameSet, children }: { auth: Auth; wide?: boolean; full?: boolean; bar?: ReactNode; gameSet?: string; children: ReactNode }) {
  const { current } = useGame()
  const own = gameSet ?? current
  const look = lookCss(aboutOf(own).look)
  return (
    <RulesProvider gameSet={own}>
      <main className={bar ? 'table' : full ? 'full' : wide ? 'wide' : undefined}>
        {look && <style>{look}</style>}
        <div className="topbar">
          <GameSwitcher home={!!bar || auth.state.status !== 'signedIn'} />
          {auth.state.status === 'signedIn' && <TopNav gameSet={own} picked={current} />}
          {bar}
          <AccountBar auth={auth} gameSet={gameSet} />
        </div>
        {children}
      </main>
    </RulesProvider>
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
