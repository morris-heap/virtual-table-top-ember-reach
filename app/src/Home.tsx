// Home for a signed-in player (VTTER-320): the Game being played now, your other Games, your Mythos (VTTER-317) and maps,
// your characters and the friends who are online. Someone with nothing yet gets every way in instead (home/FirstVisit.tsx).
// Each part loads by itself, so one that fails says so and leaves the rest working. It shows the game being looked at (VTTER-343), and
// what is waiting for you in another one.
import { useEffect } from 'react'
import { gamesApi, mapsApi, mythosApi, profileApi } from './api/client.ts'
import type { HomeGame } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { NO_CHARACTERS } from './Characters.tsx'
import CharacterTools from './characters/CharacterTools.tsx'
import { characters as charactersApi } from './characters/current.ts'
import { characterLine } from './engine/characterLine.ts'
import { hasAdventures, hasCharacters, looseIn, noCharactersIn, waitingElsewhere } from './engine/gameChoice.ts'
import { gamesInOrder } from './engine/home.ts'
import { leftPlayLabel, splitInPlay } from './engine/leftPlay.ts'
import { usedInLabel } from './engine/mapGroups.ts'
import { FriendsOnline } from './Friends.tsx'
import { useGame } from './gameContext.ts'
import GameSetTag from './GameSetTag.tsx'
import { FirstAdventure, PlayingNow } from './home/Banner.tsx'
import FirstVisit from './home/FirstVisit.tsx'
import HomeGames from './home/HomeGames.tsx'
import HomeMythos from './home/HomeMythos.tsx'
import Section, { Face } from './home/Section.tsx'
import Link from './Link.tsx'
import { NO_MAPS } from './maps/Maps.tsx'
import MapThumb from './maps/MapThumb.tsx'
import { recentFirst } from './recent.ts'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'
import { useMyPortraits } from './useMyPortraits.ts'

/** How many characters, maps and Mythoi Home shows. */
const RECENT = 3

/** "All maps", or how many there are once some aren't shown. */
const allOf = (total: number, what: string) => (total > RECENT ? `See all ${total} ${what}` : `All ${what}`)

export default function Home({ auth, name }: { auth: Auth; name: string }) {
  const games = useLoad(gamesApi.listNow)
  const characters = useLoad(charactersApi.list)
  const mythos = useLoad(mythosApi.home)
  const maps = useLoad(mapsApi.listWithUses)
  const profile = useLoad(profileApi.get)
  const portraits = useMyPortraits()

  // Coming back to the tab shows where the Games stand now. A failed read keeps what is on the screen.
  const { set: setGames } = games
  useEffect(() => {
    let live = true
    const read = () => { if (document.visibilityState === 'visible') gamesApi.listNow().then(g => { if (live) setGames(g) }, () => {}) }
    document.addEventListener('visibilitychange', read)
    return () => { live = false; document.removeEventListener('visibilitychange', read) }
  }, [setGames])

  const me = profile.state.status === 'ready' ? profile.state.data : null
  const shownName = me?.displayName || name
  async function turnOnGm() {
    profile.set(await profileApi.update({ gameMaster: true }))
  }

  const { current, shows } = useGame()
  const allGames = games.state.status === 'ready' ? games.state.data : []
  const here = allGames.filter(g => shows(g.gameSet))
  const elsewhere = waitingElsewhere(allGames, shows)
  const everyone = characters.state.status === 'ready' ? characters.state.data : []
  const mine = everyone.filter(c => shows(c.gameSet as string | undefined))
  const mythoi = mythos.state.status === 'ready' ? mythos.state.data.mythos.filter(m => shows(m.gameSet)) : []
  const loose = mythos.state.status === 'ready' ? looseIn(mythos.state.data.loose, shows) : { sagas: 0, adventures: 0 }
  const myMaps = maps.state.status === 'ready' ? maps.state.data.maps.filter(m => shows(m.gameSet)) : []

  // Until these say what someone has, neither page is known to be the right one.
  const parts = [games.state, characters.state, mythos.state, maps.state]
  const nothing = games.state.status === 'ready' && here.length === 0
    && characters.state.status === 'ready' && mine.length === 0
    && mythos.state.status === 'ready' && mythoi.length + loose.sagas + loose.adventures === 0
    && maps.state.status === 'ready' && myMaps.length === 0
  const something = parts.some(p => p.status === 'error')
    || here.length > 0 || mine.length > 0
    || parts.every(p => p.status === 'ready')

  const characterName = (g: HomeGame) => everyone.find(c => c.id === g.now.characterId)?.name
  const { playing, rest } = gamesInOrder(here)

  return (
    <Shell auth={auth} wide>
      <div className="home">
        <h1>Welcome, {shownName}.{nothing && ' Pick any way in.'}</h1>
        {elsewhere.length > 0 && (
          <Section id="elsewhere-title" title="Waiting for you in another game">
            <HomeGames elsewhere games={elsewhere} characterName={characterName} />
          </Section>
        )}
        {nothing
          ? <FirstVisit profile={me} turnOnGm={turnOnGm} />
          : !something
            ? <LoadState state={{ status: 'loading' }} reload={games.reload} what="your Games" />
            : (
              <>
                {playing && <PlayingNow game={playing} character={characterName(playing)} />}
                {games.state.status === 'ready' && here.length === 0 && <FirstAdventure isGm={!!me?.gameMaster} turnOnGm={turnOnGm} />}
                <div className="home-columns">
                  <div className="home-main">
                    <Section id="games-title" title={playing ? 'Your other Games' : 'Your Games'} links={<>
                      <Link to="/adventures">New Game</Link>
                      <Link to="/games">Browse Games</Link>
                    </>}>
                      {games.state.status !== 'ready'
                        ? <LoadState state={games.state} reload={games.reload} what="your Games" />
                        : rest.length > 0
                          ? <HomeGames games={rest} characterName={characterName} />
                          : <p className="muted">{playing ? 'No other Games.' : 'No Games yet. Start one from an adventure, or join one someone else made public.'}</p>}
                    </Section>

                    <Section id="mythos-title" title="Your Mythos" links={<>
                      <Link to={{ name: 'mythos', id: 'new' }}>New Mythos</Link>
                      {hasAdventures(current) && <Link to={{ name: 'adventure', id: 'new' }}>New adventure</Link>}
                      <Link to="/mythos">{allOf(mythoi.length, 'Mythos')}</Link>
                    </>}>
                      {mythos.state.status !== 'ready'
                        ? <LoadState state={mythos.state} reload={mythos.reload} what="your Mythos" />
                        : <HomeMythos mythoi={mythoi} loose={loose} />}
                    </Section>

                    <Section id="maps-title" title="Your maps" links={<>
                      <Link to={{ name: 'newMap' }}>New map</Link>
                      <Link to="/maps">{allOf(myMaps.length, 'maps')}</Link>
                    </>}>
                      {maps.state.status !== 'ready'
                        ? <LoadState state={maps.state} reload={maps.reload} what="your maps" />
                        : myMaps.length === 0
                          ? <p className="muted">{NO_MAPS}</p>
                          : (
                            <ul className="home-maps">
                              {recentFirst(myMaps, RECENT).map(m => (
                                <li key={m.id} className="map-card">
                                  <Link to={{ name: 'map', id: m.id }} className="map-card-link"><MapThumb id={m.id} updatedAt={m.updatedAt} /><b>{m.name}</b></Link>
                                  <span className="muted">{usedInLabel(m.usedIn)}</span>
                                  <GameSetTag listed id={m.gameSet} />
                                </li>
                              ))}
                            </ul>
                          )}
                    </Section>
                  </div>

                  <div className="home-side">
                    <Section small id="characters-title" title="Characters" links={<>
                      {hasCharacters(current) && <Link to={{ name: 'character', id: 'new' }}>New character</Link>}
                      {mine.length > RECENT && <Link to="/characters">See all {mine.length}</Link>}
                    </>}>
                      {characters.state.status !== 'ready'
                        ? <LoadState state={characters.state} reload={characters.reload} what="your characters" />
                        : mine.length === 0
                          ? <p className="muted">{hasCharacters(current) ? <>{NO_CHARACTERS} Or <Link to="/characters">take a ready-made one</Link>.</> : noCharactersIn(current)}</p>
                          : (
                            <ul className="home-rows">
                              {/* Those still in play first: a character who died is rarely the one you came for. */}
                              {(({ active, gone }) => [...recentFirst(active, RECENT), ...recentFirst(gone, RECENT)].slice(0, RECENT))(splitInPlay(mine)).map(c => (
                                <li key={c.id}>
                                  <Face name={c.name} src={portraits[c.id]} />
                                  <div className="home-row-words">
                                    <Link to={{ name: 'character', id: c.id }}>{c.name}</Link>
                                    <span className="muted">Level {c.level}{characterLine(c) && ` · ${characterLine(c)}`} <GameSetTag listed id={c.gameSet} /></span>
                                    {c.leftPlay && <span className="chip-tag left-play">{leftPlayLabel(c.leftPlay, c.gameSet)}</span>}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                    </Section>
                    <FriendsOnline />
                    <Section small id="roll-title" title="Roll some dice">
                      <Link to="/roller" className="home-link">Test roller</Link>
                    </Section>
                  </div>
                </div>
              </>
            )}
        <CharacterTools auth={auth} reload={characters.reload} />
      </div>
    </Shell>
  )
}
