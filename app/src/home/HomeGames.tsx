// Your Games on Home (VTTER-320), each with your part in it and where it stands.
import { useState } from 'react'
import type { HomeGame } from '../api/types.ts'
import { atTheTable, standing, yourPart } from '../engine/home.ts'
import GameSetTag from '../GameSetTag.tsx'
import Link from '../Link.tsx'

/** How many show before "Show more". */
const FEW = 5

/** `elsewhere` is for Games of another game than the one being looked at (VTTER-343), so each says which. */
export default function HomeGames({ games, characterName, elsewhere = false }: { elsewhere?: boolean; games: HomeGame[]; characterName: (g: HomeGame) => string | undefined }) {
  const [all, setAll] = useState(false)
  return (
    <>
      <ul className="home-rows">
        {(all ? games : games.slice(0, FEW)).map(g => (
          <li key={g.id}>
            <div className="home-row-words">
              <Link to={{ name: 'game', id: g.id }}>{g.name}</Link>
              <span className="muted">{yourPart(g, characterName(g))}{g.now.online.length > 0 && `. ${atTheTable(g.now.online)}`} <GameSetTag listed={!elsewhere} id={g.gameSet} /></span>
            </div>
            <span className={g.now.status === 'running' ? 'home-standing live' : 'home-standing'}>{standing(g.now)}</span>
            <Link to={{ name: 'game', id: g.id }} className="account-btn" aria-label={`Open ${g.name}`}>Open</Link>
          </li>
        ))}
      </ul>
      {!all && games.length > FEW && <button type="button" className="link-btn home-more" onClick={() => setAll(true)}>Show {games.length - FEW} more</button>}
    </>
  )
}
