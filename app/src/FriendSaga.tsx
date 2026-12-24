// A Saga a friend shared with friends (VTTER-236), read-only. Sharing a Saga does not share its adventures: one the
// friend hasn't shared arrives as a bare placeholder, with no title or id. The API answers 404 for anyone who isn't
// their friend, for a Saga that isn't shared, and for one that doesn't exist, so all three read the same here.
import { friendsApi } from './api/client.ts'
import type { Auth } from './auth/useAuth.ts'
import { levelRange } from './engine/adventure.ts'
import { isAnyLevel } from './engine/saga.ts'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

export default function FriendSaga({ auth, playerId, id }: { auth: Auth; playerId: string; id: string }) {
  const saga = useLoad(() => friendsApi.saga(playerId, id), [playerId, id])
  if (saga.state.status !== 'ready') {
    return (
      <Shell auth={auth}>
        <LoadState state={saga.state} reload={saga.reload} what="the Saga" />
        <p><Link to="/friends" className="account-btn">Back to friends</Link></p>
      </Shell>
    )
  }
  const s = saga.state.data
  return (
    <Shell auth={auth} gameSet={s.gameSet}>
      <header>
        <p className="eyebrow">Saga shared by a friend · {playerId}</p>
        <h1>{s.title}</h1>
        <GameSetTag id={s.gameSet} />
        {s.mythos && <p className="sub">Set in <Link to={{ name: 'friendMythos', playerId, id: s.mythos.id }}>{s.mythos.title}</Link></p>}
      </header>

      {s.summary && <section className="panel" aria-label="Summary"><p>{s.summary}</p></section>}

      <section className="panel" aria-labelledby="friend-saga-adventures">
        <h2 id="friend-saga-adventures">Adventures</h2>
        {s.adventures.length === 0 && <p className="muted">No adventures in this Saga yet.</p>}
        <ol className="rows saga-entries">
          {s.adventures.map((e, i) => (
            <li key={i} className="row">
              <span className="muted">{i + 1}.</span>
              {e.hidden
                ? <span className="muted">Not shared with you</span>
                : (
                  <>
                    {e.source === 'own'
                      ? <Link to={{ name: 'friendAdventure', playerId, id: e.id }}><b>{e.title}</b></Link>
                      : <Link to={{ name: 'builtIn', slug: e.id }}><b>{e.title}</b></Link>}
                    <span className="muted">{isAnyLevel(e, s.gameSet) ? 'Any level' : levelRange(e)}</span>
                    {e.source === 'builtin' && <span className="chip-tag">Built-in</span>}
                  </>
                )}
            </li>
          ))}
        </ol>
      </section>

      <p><Link to="/friends" className="account-btn">Back to friends</Link></p>
    </Shell>
  )
}
