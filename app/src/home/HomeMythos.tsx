// Your Mythos on Home (VTTER-317): the one changed last with its Sagas and their adventures in order, the next two, and
// what no Mythos leads to.
import type { LooseEnds, OwnMythosShelf, OwnShelfSaga } from '../api/types.ts'
import { levelRange } from '../engine/adventure.ts'
import { mythosFirst } from '../engine/home.ts'
import { MYTHOS_EXPLAINED, sagaLevels } from '../engine/mythos.ts'
import { isAnyLevel } from '../engine/saga.ts'
import GameSetTag from '../GameSetTag.tsx'
import Link from '../Link.tsx'

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

function SagaColumn({ saga: s, gameSet }: { saga: OwnShelfSaga; gameSet: string }) {
  return (
    <li>
      <h4><Link to={{ name: 'saga', id: s.id }}>{s.title}</Link></h4>
      <p className="muted">Saga · {sagaLevels(s, gameSet)}</p>
      {s.adventures.length > 0 && (
        <ol>
          {s.adventures.map((a, i) => (
            <li key={`${a.source}-${a.id}`}>
              <span className="home-number" aria-hidden="true">{i + 1}</span>
              <Link to={a.source === 'builtin' ? { name: 'builtIn', slug: a.id } : { name: 'adventure', id: a.id }}>{a.title}</Link>
              {!isAnyLevel(a, gameSet) && <span className="muted">{levelRange(a)}</span>}
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}

export default function HomeMythos({ mythoi, loose }: { mythoi: OwnMythosShelf[]; loose: LooseEnds }) {
  const { newest: m, next } = mythosFirst(mythoi, 2)
  const also = next.length > 0 || loose.sagas > 0 || loose.adventures > 0
  return (
    <>
      {m === null
        ? <p className="muted">{MYTHOS_EXPLAINED}</p>
        : (
          <div className="panel home-mythos">
            <div className="home-mythos-head">
              <div>
                <p className="home-kicker">Mythos</p>
                <h3><Link to={{ name: 'mythos', id: m.id }} className="heading-link">{m.title}</Link></h3>
                {m.summary && <p className="muted">{m.summary}</p>}
                <GameSetTag listed id={m.gameSet} />
              </div>
              <Link to={{ name: 'mythos', id: m.id }} className="account-btn" aria-label={`Open ${m.title}`}>Open</Link>
            </div>
            {m.sagas.length === 0
              ? <p className="muted">No Sagas in it yet.</p>
              : <ul className="home-sagas">{m.sagas.map(s => <SagaColumn key={s.id} saga={s} gameSet={m.gameSet} />)}</ul>}
            <Link to={{ name: 'saga', id: 'new', mythosId: m.id }} className="home-link" aria-label={`New Saga in ${m.title}`}>New Saga here</Link>
          </div>
        )}
      {also && (
        <div className="home-also">
          <p className="muted" id="also-yours">Also yours:</p>
          <ul aria-labelledby="also-yours">
            {next.map(x => <li key={x.id}><Link to={{ name: 'mythos', id: x.id }}>{x.title}</Link> <span className="muted">Mythos, {count(x.sagas.length, 'Saga')}</span></li>)}
            {loose.sagas > 0 && <li><Link to="/sagas">{count(loose.sagas, 'Saga')} in no Mythos</Link></li>}
            {loose.adventures > 0 && <li><Link to="/adventures">{count(loose.adventures, 'adventure')} in no Saga</Link></li>}
          </ul>
        </div>
      )}
    </>
  )
}
