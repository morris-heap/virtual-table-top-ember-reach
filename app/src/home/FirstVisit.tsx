// Home for someone with nothing yet (VTTER-320): every way in, side by side.
import type { Profile } from '../api/types.ts'
import { characterLine } from '../engine/characterLine.ts'
import { hasAdventures, hasCharacters } from '../engine/gameChoice.ts'
import { premadeOf } from '../engine/premade.ts'
import { useGame } from '../gameContext.ts'
import Link from '../Link.tsx'
import { navigate } from '../nav.ts'
import PlayerId from '../PlayerId.tsx'
import { portraitSrc } from '../portraitSrc.ts'
import { useChoosePremade } from '../useChoosePremade.ts'
import { FirstAdventure } from './Banner.tsx'
import Section, { Face } from './Section.tsx'

/** How many ready-made characters show before "See all". */
const FEW = 6

function ReadyMade() {
  const { current } = useGame()
  const premade = hasCharacters(current) ? premadeOf(current) : []
  const { choose, copying, error } = useChoosePremade(c => navigate(`/characters/${c.id}`))
  if (premade.length === 0) return null
  return (
    <Section id="ready-title" title="Take a ready-made character" links={<>
      {premade.length > FEW && <Link to="/characters">See all {premade.length}</Link>}
      <Link to={{ name: 'character', id: 'new' }}>Make my own</Link>
    </>}>
      {error && <p className="notice error" role="alert">{error}</p>}
      <ul className="home-ready">
        {premade.slice(0, FEW).map(p => (
          <li key={p.id}>
            <button type="button" disabled={copying} onClick={() => void choose(p)}>
              <Face name={String(p.sheet.name)} src={p.portrait && portraitSrc(p.portrait)} />
              <span><b>{p.sheet.name}</b><span className="muted">{characterLine({ ...p.sheet, gameSet: current })}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export default function FirstVisit({ profile, turnOnGm }: { profile: Profile | null; turnOnGm: () => Promise<void> }) {
  const { current } = useGame()
  return (
    <>
      <FirstAdventure isGm={!!profile?.gameMaster} turnOnGm={turnOnGm} />
      <ReadyMade />
      <div className="home-ways">
        <Section id="join-title" title="Join a friend's Game">
          <p className="muted">Send your GM this player ID and they can invite you.</p>
          {profile ? <PlayerId playerId={profile.playerId} /> : <p><Link to="/profile">Find your player ID in Settings</Link></p>}
          <Link to="/games" className="home-link">Or browse public Games</Link>
        </Section>
        <Section id="build-title" title="Build a world or universe">
          <p className="muted">Start with a Mythos, as big or small as you like. Set Sagas in it, and fill each Saga with adventures.</p>
          <div className="home-links">
            <Link to={{ name: 'mythos', id: 'new' }} className="account-btn">New Mythos</Link>
            {hasAdventures(current) && <Link to={{ name: 'adventure', id: 'new' }}>Just write one adventure</Link>}
            <Link to={{ name: 'newMap' }}>Draw a map</Link>
          </div>
        </Section>
        <Section id="learn-title" title="Try the dice">
          <p className="muted">Roll a Test and see what happens.</p>
          <div className="home-links"><Link to="/roller" className="account-btn">Test roller</Link></div>
        </Section>
      </div>
    </>
  )
}
