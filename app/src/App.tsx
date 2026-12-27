// Chooses the screen (VTTER-59): the landing page for signed-out visitors, Home and its screens for signed-in
// players (VTTER-71), and the Test roller as a guest when a visitor picks "Try the Test roller" (kept for this tab only).
import { lazy, Suspense, useEffect, useState } from 'react'
import AdventureEditor from './AdventureEditor.tsx'
import Adventures from './Adventures.tsx'
import AdventureView from './AdventureView.tsx'
import Boundary from './Boundary.tsx'
import BrowseGames from './BrowseGames.tsx'
import FriendAdventure from './FriendAdventure.tsx'
import FriendMythos from './FriendMythos.tsx'
import FriendSaga from './FriendSaga.tsx'
import Friends from './Friends.tsx'
import GamePage from './GamePage.tsx'
import CharacterPage from './CharacterPage.tsx'
import Characters from './Characters.tsx'
import { useGame } from './gameContext.ts'
import GameProvider from './GameProvider.tsx'
import Home from './Home.tsx'
import Landing, { Logo } from './Landing.tsx'
import Maps from './maps/Maps.tsx'
import { navigate, useRoute } from './nav.ts'
import Profile from './Profile.tsx'
import Roller from './Roller.tsx'
import Mythoi from './Mythoi.tsx'
import MythosEditor from './MythosEditor.tsx'
import MythosPage from './MythosPage.tsx'
import SagaEditor from './SagaEditor.tsx'
import Sagas from './Sagas.tsx'
import type { Route } from './router.ts'
import { useAppPresence } from './usePresence.ts'
import { sentTo } from './auth/returnTo.ts'
import { useAuth, type Auth } from './auth/useAuth.ts'
import Link from './Link.tsx'
import { storageKey } from './product.ts'

// The editor's canvas code is only needed on a map page, so it loads on demand like the dice tray.
const MapEditor = lazy(() => import('./maps/MapEditor.tsx'))
const Library = lazy(() => import('./Library.tsx'))
const Slice = lazy(() => import('./slice/Slice.tsx'))

const GUEST = storageKey('guest')

function readGuest(): boolean {
  try {
    return sessionStorage.getItem(GUEST) === '1'
  } catch {
    return false
  }
}

function writeGuest(on: boolean) {
  try {
    if (on) sessionStorage.setItem(GUEST, '1')
    else sessionStorage.removeItem(GUEST)
  } catch {
    // Storage blocked: guest mode still works until the page reloads.
  }
}

/** An address that matches no screen goes back to Home. */
function GoHome() {
  useEffect(() => navigate('/', { replace: true }), [])
  return null
}

/** The Library, whoever is reading (VTTER-315). It is the same component while the sign-in is checked, so nothing is lost. */
function Books({ auth, route }: { auth: Auth; route: Extract<Route, { name: 'library' }> }) {
  useAppPresence(auth.state.status === 'signedIn')
  const { ready } = useGame()
  if (!route.gameSet && !ready) return <p className="muted" role="status">Opening the Library…</p>
  return <Boundary label="the Library"><Suspense fallback={<p className="muted" role="status">Opening the Library…</p>}><Library auth={auth} gameSet={route.gameSet} bookId={route.book} chapter={route.chapter} section={route.section} /></Suspense></Boundary>
}

const Splash = () => (
  <div className="splash" role="status" aria-live="polite">
    <Logo size={56} />
    <span>Lighting the forge…</span>
  </div>
)

/** The screens for a signed-in player (VTTER-71). */
function SignedIn({ auth, name }: { auth: Auth; name: string }) {
  const route = useRoute()
  const { ready } = useGame()
  useAppPresence(route.name !== 'game' && route.name !== 'gameSettings')
  if (!ready) return <Splash />
  switch (route.name) {
    case 'home': return <Home auth={auth} name={name} />
    case 'profile': return <Profile auth={auth} name={name} />
    case 'roller': return <Roller auth={auth} onHome={() => navigate('/')} />
    case 'characters': return <Characters auth={auth} />
    case 'character': return <CharacterPage auth={auth} id={route.id} />
    case 'adventures': return <Adventures auth={auth} />
    case 'adventure': return <AdventureEditor auth={auth} id={route.id} sagaId={route.sagaId} />
    case 'saga': return <SagaEditor auth={auth} id={route.id} mythosId={route.mythosId} />
    case 'sagas': return <Sagas auth={auth} />
    case 'mythosList': return <Mythoi auth={auth} />
    case 'mythos': return route.id === 'new' ? <MythosEditor auth={auth} id="new" /> : <MythosPage auth={auth} id={route.id} />
    case 'mythosEdit': return <MythosEditor auth={auth} id={route.id} />
    case 'builtIn': return <AdventureView auth={auth} slug={route.slug} />
    case 'maps': return <Maps auth={auth} />
    case 'newMap': return <Maps auth={auth} startNew mythosId={route.mythosId} />
    case 'map': return <Boundary label="the map editor"><Suspense fallback={<p className="muted">Loading the map editor…</p>}><MapEditor auth={auth} id={route.id} /></Suspense></Boundary>
    case 'games': return <BrowseGames auth={auth} />
    // One page for both, so going to the settings and back keeps the table's connection.
    case 'game':
    case 'gameSettings': return <GamePage auth={auth} id={route.id} settings={route.name === 'gameSettings'} />
    // One page for both, so opening a chat keeps the list.
    case 'friends':
    case 'chat': return <Friends auth={auth} playerId={route.name === 'chat' ? route.playerId : undefined} />
    case 'friendAdventure': return <FriendAdventure auth={auth} playerId={route.playerId} id={route.id} />
    case 'friendSaga': return <FriendSaga auth={auth} playerId={route.playerId} id={route.id} />
    case 'friendMythos': return <FriendMythos auth={auth} playerId={route.playerId} id={route.id} />
    case 'slice': return <Boundary label="this battle"><Suspense fallback={<p className="muted">Loading…</p>}><Slice gameSet={route.gameSet} auth={auth} /></Suspense></Boundary>
    case 'library': return null // App draws it, for everyone.
    case 'notFound': return <GoHome />
  }
}

export default function App() {
  const auth = useAuth()
  const account = auth.state.status === 'signedIn' ? auth.state.user.sub : null
  const screens = <Screens auth={auth} />
  return account ? <GameProvider key={account} account={account}>{screens}</GameProvider> : screens
}

function Screens({ auth }: { auth: Auth }) {
  const route = useRoute()
  const [guest, setGuest] = useState(readGuest)

  const sent = sentTo(route)
  // A link that needs an account always shows the front page, so trying the roller leaves it. Back returns to it.
  const enterGuest = () => { writeGuest(true); setGuest(true); if (sent) navigate('/'); else window.scrollTo(0, 0) }
  const leaveGuest = () => { writeGuest(false); setGuest(false); window.scrollTo(0, 0) }

  if (route.name === 'library') return <Books auth={auth} route={route} />
  if (auth.state.status !== 'loading' && auth.state.status !== 'signedIn') {
    if (route.name === 'characters') return <Characters auth={auth} />
    if (route.name === 'character') return <CharacterPage auth={auth} id={route.id} />
  }

  switch (auth.state.status) {
    case 'disabled': // no accounts configured: straight to the roller
      return <><Link to="/characters">Your local characters</Link><Roller auth={auth} /></>
    case 'signedIn':
      return <SignedIn auth={auth} name={auth.state.user.name} />
    case 'loading':
      return <Splash />
    case 'signedOut':
      // A failed sign-in returns to the landing page so its error shows next to the buttons.
      return guest && !sent && !auth.state.error
        ? <Roller auth={auth} onHome={leaveGuest} />
        : <Landing auth={auth} onGuest={enterGuest} sent={sent} />
  }
}
