import CharacterTools from './characters/CharacterTools.tsx'
import { characters as charactersApi } from './characters/current.ts'
// Home for a signed-in player (VTTER-71): your Games, then your most recent characters, adventures, Sagas (VTTER-236) and maps, each with
// its GameSet (VTTER-144). The full lists live on their own screens: /characters, /adventures and /maps.
import { adventuresApi, gamesApi, mapsApi, profileApi, sagasApi } from './api/client.ts'
import type { Auth } from './auth/useAuth.ts'
import { AdventureRows, NO_ADVENTURES, NO_SAGAS, SagaRows } from './Adventures.tsx'
import { FriendsOnline } from './Friends.tsx'
import { CharacterRows, NO_CHARACTERS } from './Characters.tsx'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import { MapRow, NO_MAPS } from './maps/Maps.tsx'
import { recentFirst } from './recent.ts'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

/** How many characters, adventures and maps Home shows before "See all". */
const RECENT = 3

function SeeAll({ to, total, what }: { to: string; total: number; what: string }) {
  return total > RECENT ? <p className="see-all"><Link to={to}>See all {total} {what}</Link></p> : null
}

export default function Home({ auth, name }: { auth: Auth; name: string }) {
  const characters = useLoad(charactersApi.list)
  const adventures = useLoad(adventuresApi.list)
  const profile = useLoad(profileApi.get)
  const games = useLoad(gamesApi.list)
  const maps = useLoad(mapsApi.list)
  const sagas = useLoad(sagasApi.list)

  // A Game Master sees the GM tools. Until the profile loads, show the player view.
  const isGm = profile.state.status === 'ready' && profile.state.data.gameMaster
  const shownName = (profile.state.status === 'ready' && profile.state.data.displayName) || name

  return (
    <Shell auth={auth} wide>
      <header>
        <p className="eyebrow">Your table</p>
        <h1>Welcome, {shownName}</h1>
      </header>

      <section className="panel" aria-labelledby="games-title">
        <div className="panel-head">
          <h2 id="games-title">Games</h2>
          {/* Public Games anyone can join (VTTER-76). Open to players and GMs alike. */}
          <Link to="/games" className="account-btn">Browse games</Link>
        </div>
        {games.state.status !== 'ready'
          ? <LoadState state={games.state} reload={games.reload} what="your Games" />
          : games.state.data.length === 0
            ? (
              <p className="muted">
                No Games yet. Pick “Play solo” on a built-in <Link to="/adventures">adventure</Link> to start one alone
                {isGm ? ', or “Create game” to run one for friends.' : <>. To run one for friends, turn on Game Master in <Link to="/profile">Settings</Link>.</>}
                {' '}You can also <Link to="/games">browse public Games</Link> to join someone else's table.
              </p>
            )
            : (
              <ul className="rows">
                {games.state.data.map(g => (
                  <li key={g.id} className="row">
                    <Link to={{ name: 'game', id: g.id }}><b>{g.name}</b></Link>
                    <span className="muted">
                      {g.solo ? 'Solo' : `${g.role === 'gm' ? 'You run it' : 'You play'} · ${g.memberCount} ${g.memberCount === 1 ? 'person' : 'people'}`}
                      {' · '}{g.visibility === 'public' ? 'Public' : 'Private'}
                    </span>
                    <GameSetTag id={g.gameSet} />
                  </li>
                ))}
              </ul>
            )}
      </section>

      <FriendsOnline />

      <div className="home-grid">
        <section className="panel" aria-labelledby="characters-title">
          <div className="panel-head">
            <h2 id="characters-title"><Link to="/characters" className="heading-link">Characters</Link></h2>
            <Link to={{ name: 'character', id: 'new' }} className="account-btn primary">New character</Link>
          </div>
          {characters.state.status !== 'ready'
            ? <LoadState state={characters.state} reload={characters.reload} what="your characters" />
            : characters.state.data.length === 0
              ? <p className="muted">{NO_CHARACTERS}</p>
              : (
                <>
                  <CharacterRows characters={recentFirst(characters.state.data, RECENT)} />
                  <SeeAll to="/characters" total={characters.state.data.length} what="characters" />
                </>
              )}
          <p className="fine">Rolling a Test? <Link to="/roller">Open the Test roller</Link>.</p>
        </section>

        <section className="panel" aria-labelledby="adv-title">
          <div className="panel-head">
            <h2 id="adv-title"><Link to="/adventures" className="heading-link">Adventures</Link></h2>
            <Link to={{ name: 'adventure', id: 'new' }} className="account-btn primary">New adventure</Link>
          </div>
          {adventures.state.status !== 'ready'
            ? <LoadState state={adventures.state} reload={adventures.reload} what="your adventures" />
            : adventures.state.data.length === 0
              ? <p className="muted">{NO_ADVENTURES}</p>
              : (
                <>
                  <AdventureRows adventures={recentFirst(adventures.state.data, RECENT)} isGm={isGm} />
                  <SeeAll to="/adventures" total={adventures.state.data.length} what="adventures" />
                </>
              )}
          <p className="fine">Want something ready to play? <Link to="/adventures">Browse the built-in adventures</Link>.</p>
        </section>

        <section className="panel" aria-labelledby="sagas-home-title">
          <div className="panel-head">
            <h2 id="sagas-home-title"><Link to="/adventures" className="heading-link">Sagas</Link></h2>
            <Link to={{ name: 'saga', id: 'new' }} className="account-btn primary">New Saga</Link>
          </div>
          {sagas.state.status !== 'ready'
            ? <LoadState state={sagas.state} reload={sagas.reload} what="your Sagas" />
            : sagas.state.data.length === 0
              ? <p className="muted">{NO_SAGAS}</p>
              : (
                <>
                  <SagaRows sagas={recentFirst(sagas.state.data, RECENT)} />
                  <SeeAll to="/adventures" total={sagas.state.data.length} what="Sagas" />
                </>
              )}
        </section>

        <section className="panel" aria-labelledby="maps-title">
          <div className="panel-head">
            <h2 id="maps-title"><Link to="/maps" className="heading-link">Maps</Link></h2>
            <Link to={{ name: 'newMap' }} className="account-btn primary">New map</Link>
          </div>
          {maps.state.status !== 'ready'
            ? <LoadState state={maps.state} reload={maps.reload} what="your maps" />
            : maps.state.data.maps.length === 0
              ? <p className="muted">{NO_MAPS}</p>
              : (
                <>
                  <ul className="rows">{recentFirst(maps.state.data.maps, RECENT).map(m => <MapRow key={m.id} map={m} />)}</ul>
                  <SeeAll to="/maps" total={maps.state.data.maps.length} what="maps" />
                </>
              )}
        </section>
      </div>
      <CharacterTools auth={auth} reload={characters.reload} />
    </Shell>
  )
}
