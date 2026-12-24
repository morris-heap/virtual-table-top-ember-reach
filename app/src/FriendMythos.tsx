// A Mythos a friend shared with friends (VTTER-239), read-only. The API never sends its GM notes, so there is
// nothing here to hide. It answers 404 for anyone who isn't their friend, for a Mythos that isn't shared, and for one
// that doesn't exist, so all three read the same here.
import { friendsApi } from './api/client.ts'
import type { Auth } from './auth/useAuth.ts'
import { groupByType } from './engine/mythos.ts'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

export default function FriendMythos({ auth, playerId, id }: { auth: Auth; playerId: string; id: string }) {
  const mythos = useLoad(() => friendsApi.mythos(playerId, id), [playerId, id])
  if (mythos.state.status !== 'ready') {
    return (
      <Shell auth={auth}>
        <LoadState state={mythos.state} reload={mythos.reload} what="the Mythos" />
        <p><Link to="/friends" className="account-btn">Back to friends</Link></p>
      </Shell>
    )
  }
  const m = mythos.state.data
  const groups = groupByType(m.entries)
  return (
    <Shell auth={auth} gameSet={m.gameSet}>
      <header>
        <p className="eyebrow">Mythos shared by a friend · {playerId}</p>
        <h1>{m.title}</h1>
        <GameSetTag id={m.gameSet} />
      </header>

      {m.summary && <section className="panel" aria-label="Summary"><p>{m.summary}</p></section>}

      <section className="panel" aria-labelledby="friend-mythos-entries">
        <h2 id="friend-mythos-entries">What's in it</h2>
        {groups.length === 0 && <p className="muted">Nothing written yet.</p>}
        {groups.map(g => (
          <div key={g.type}>
            <h3 className="group-title">{g.label}</h3>
            <ul className="rows mythos-entries">
              {g.entries.map(e => (
                <li key={e.id} className="mythos-entry">
                  <b>{e.name}</b>
                  {e.text && <p>{e.text}</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <p><Link to="/friends" className="account-btn">Back to friends</Link></p>
    </Shell>
  )
}
