// What only the GM keeps between scenes (VTTER-232): offering a rest and seeing who has taken it, how each NPC and foe feels
// and whom they stand with, and the adventure's own counters. The rests, the steps of an attitude and when one may join a
// character are the GameSet's. The API sends `cast` and `counters` to the GM alone.
import type { Game, LiveChange, LiveView } from './api/types.ts'
import { rulesOf } from './engine/adventure.ts'
import { characterNames } from './engine/live.ts'
import { TakeRest } from './Rests.tsx'

type Change = (c: LiveChange) => Promise<boolean>
interface Props {
  game: Game; view: LiveView; busy: boolean; change: Change
  /** Nobody rests between sessions. */
  running: boolean
}

export default function StoryPanel(props: Props) {
  if (props.game.role !== 'gm') return null
  return <>{props.running && <Offer {...props} />}<Counters {...props} /><Attitudes {...props} /></>
}

function Offer({ game, view, busy, change }: Props) {
  const rests = rulesOf(view.gameSet).rests ?? []
  const nameOf = characterNames(game)
  const { rest } = view
  if (!rests.length || !view.characters.length) return null
  return (
    <section className="panel" aria-labelledby="rests-title">
      <h2 id="rests-title">Rests</h2>
      {view.fight
        ? <p className="muted">Nobody can rest during a fight.</p>
        : rest
          ? (
            <>
              <p><b>{rest.label}</b> is on offer.</p>
              <ul className="rows">
                {rest.seats.map(s => (
                  <li key={s.characterId} className="row rest-row">
                    <b>{nameOf(s.characterId)}</b>
                    {s.done ? <span className="muted">Rested</span> : s.can ? <TakeRest rest={rest} seat={s} busy={busy} change={change} name={nameOf(s.characterId)} /> : <span className="muted">Can't take it now</span>}
                  </li>
                ))}
              </ul>
              <button type="button" className="account-btn" disabled={busy} onClick={() => void change({ rest: { do: 'close' } })}>End the rest</button>
            </>
          )
          : (
            <ul className="rows">
              {rests.map(r => (
                <li key={r.id} className="row rest-row">
                  <span><b>{r.label}</b>{r.help && <><br /><span className="muted">{r.help}</span></>}</span>
                  <button type="button" className="account-btn" disabled={busy} aria-label={`Offer: ${r.label}`} onClick={() => void change({ rest: { do: 'offer', id: r.id } })}>Offer</button>
                </li>
              ))}
            </ul>
          )}
    </section>
  )
}

function Counters({ view, busy, change }: Props) {
  if (!view.counters?.length) return null
  return (
    <section className="panel" aria-labelledby="counters-title">
      <h2 id="counters-title">Counters</h2>
      <p className="fine">Only you see these.</p>
      {view.counters.map(c => {
        const step = (value: number) => void change({ counter: { id: c.id, value } })
        return (
          <div key={c.id}>
            <div className="rest-row">
              <b>{c.label}</b>
              <span className="live-stat">
                <button type="button" className="chip" disabled={busy || c.value <= 0} aria-label={`Lower ${c.label}`} onClick={() => step(c.value - 1)}>−</button>
                <span className="live-value" role="status">{c.value} of {c.max}</span>
                <button type="button" className="chip" disabled={busy || c.value >= c.max} aria-label={`Raise ${c.label}`} onClick={() => step(c.value + 1)}>+</button>
              </span>
            </div>
            {c.notes.length > 0 && <ul>{c.notes.map(n => <li key={`${n.at} ${n.text}`}>At {n.at}: {n.text}</li>)}</ul>}
          </div>
        )
      })}
    </section>
  )
}

function Attitudes({ game, view, busy, change }: Props) {
  const rules = rulesOf(view.gameSet).attitudes
  const nameOf = characterNames(game)
  if (!rules || !view.cast?.length) return null
  return (
    <section className="panel" aria-labelledby="attitudes-title">
      <h2 id="attitudes-title">Attitudes</h2>
      <ul className="rows">
        {view.cast.map(x => {
          const ref = { list: x.list, id: x.id }
          const free = view.characters.filter(c => !x.with.includes(c.characterId))
          return (
            <li key={`${x.list} ${x.id}`} className="row story-cast">
              <div className="rest-row">
                <b>{x.name}</b>
                <select aria-label={`Attitude of ${x.name}`} value={x.attitude} disabled={busy} onChange={e => void change({ cast: { ...ref, attitude: e.target.value } })}>
                  {rules.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
              {x.list === 'npcs' && !game.solo && (
                <label className="check">
                  <input type="checkbox" checked={x.shown} disabled={busy} onChange={e => void change({ cast: { ...ref, shown: e.target.checked } })} />
                  <span>Players know how {x.name} feels</span>
                </label>
              )}
              {x.with.map(id => (
                <div key={id} className="rest-row">
                  <span>With {nameOf(id)}{x.fights ? ', and fights beside them' : ''}</span>
                  <button type="button" className="account-btn" disabled={busy} aria-label={`${x.name} leaves ${nameOf(id)}`} onClick={() => void change({ cast: { ...ref, ally: { characterId: id, on: false } } })}>Leave</button>
                </div>
              ))}
              {/* An NPC is one person; a foe's stat block may stand for several. */}
              {x.willing && free.length > 0 && !(x.list === 'npcs' && x.with.length > 0) && (
                <select aria-label={`${x.name} joins`} value="" disabled={busy} onChange={e => void change({ cast: { ...ref, ally: { characterId: e.target.value, on: true } } })}>
                  <option value="" disabled>Joins a character…</option>
                  {free.map(c => <option key={c.characterId} value={c.characterId}>{nameOf(c.characterId)}</option>)}
                </select>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
