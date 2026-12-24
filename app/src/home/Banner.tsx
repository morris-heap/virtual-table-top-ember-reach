// The big banner at the top of Home (VTTER-320): the Game being played now, or a first adventure for someone with no Game.
import { useState, type ReactNode } from 'react'
import { builtInsApi, gamesApi } from '../api/client.ts'
import type { HomeGame } from '../api/types.ts'
import { atTheTable, yourPart } from '../engine/home.ts'
import { useGame } from '../gameContext.ts'
import GameSetTag from '../GameSetTag.tsx'
import Link from '../Link.tsx'
import { portraitSrc } from '../portraitSrc.ts'
import StartGame from '../StartGame.tsx'
import { useLoad } from '../useLoad.ts'

function Banner({ image, label, children }: { image?: string | null; label: string; children: ReactNode }) {
  const [broken, setBroken] = useState(false)
  const shown = image && !broken
  return (
    <section className={shown ? 'home-banner has-picture' : 'home-banner'} aria-labelledby={label}>
      {/* Decoration: the words beside it say what it is. */}
      {shown && <img src={image} alt="" onError={() => setBroken(true)} />}
      <div className="home-banner-words">{children}</div>
    </section>
  )
}

export function PlayingNow({ game: g, character }: { game: HomeGame; character?: string }) {
  // The page never waits for the picture, and does without it when it can't be had.
  const image = useLoad(async () => (g.now.image ? portraitSrc((await gamesApi.stageImage(g.id)).url) : null), [g.id, g.now.image])
  return (
    <Banner image={image.state.status === 'ready' ? image.state.data : null} label="playing-title">
      <p className="home-live"><span aria-hidden="true" />Playing now</p>
      <h2 id="playing-title">{g.name}</h2>
      <p>{yourPart(g, character)}. {atTheTable(g.now.online)}</p>
      <div className="home-banner-actions">
        <Link to={{ name: 'game', id: g.id }} className="account-btn primary">Go to the table</Link>
        <GameSetTag listed id={g.gameSet} />
      </div>
    </Banner>
  )
}

/** A built-in adventure to begin with. Draws nothing until there is one: everything else on the page works without it. */
export function FirstAdventure({ isGm, turnOnGm }: { isGm: boolean; turnOnGm: () => Promise<void> }) {
  const builtIns = useLoad(builtInsApi.list)
  const { shows } = useGame()
  if (builtIns.state.status !== 'ready') return null
  const here = builtIns.state.data.filter(b => shows(b.gameSet))
  const a = here.find(b => b.soloPlayable) ?? here[0]
  if (!a) return null
  return (
    <Banner image={a.image && portraitSrc(a.image)} label="first-title">
      <p className="home-kicker">A good first adventure</p>
      <h2 id="first-title"><Link to={{ name: 'builtIn', slug: a.id }} className="heading-link">{a.title}</Link></h2>
      <p>{a.summary}</p>
      <p className="muted">{a.hours} hours <GameSetTag listed id={a.gameSet} /></p>
      <StartGame big adventure={{ source: 'builtin', id: a.id }} gameSet={a.gameSet} title={a.title} canSolo={a.soloPlayable} isGm={isGm} turnOnGm={turnOnGm} />
    </Banner>
  )
}
