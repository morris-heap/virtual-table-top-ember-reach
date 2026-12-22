// The fight tracker on a Game page (VTTER-36, ADR 0020): the fight the API runs with the table engine, as this member may
// see it. Turns come from cards; each member plays their own hand, takes their own character's turns and rolls their own
// dodges; the GM plays the foes. Every request goes to the API, which rolls the dice, applies the GameSet's rules and
// refuses what isn't yours, so the page only offers what the view says you can do. Every word of a game comes from the
// view (its GameSet's labels), so this page names none.
//
// It comes in three parts, one for each place on the table screen (VTTER-259): FightBar across the top, FightMoves (your
// cards and what you can do) along the bottom, and FightTracker (everyone else, and the GM's controls) in the Table panel.
import { useState } from 'react'
import type { FightBody, FightSetup, FightView } from './api/types.ts'
import { yourMove } from './engine/tableScreen.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

type Action = FightView['can']['actions'][number]

/** A card as people read it: rank and suit mark, a joker, or a face-down card. */
function cardName(view: Pick<FightView, 'labels'>, card: string | null): string {
  if (card === null) return 'a face-down card'
  const [rank, suit] = card.split(':')
  if (rank === 'joker') return view.labels.joker
  return `${rank}${view.labels.suits[suit!] ?? ` ${suit}`}`
}

export default function FightTracker({ table, isGm }: { table: Live; isGm: boolean }) {
  const live = table.live
  if (!live || live.fight === undefined) return null
  const send = (fight: FightBody) => void table.change({ fight })
  return (
    <section className="panel" aria-labelledby="fight-title">
      <h2 id="fight-title">Fight</h2>
      {live.fight
        ? <Fight view={live.fight} send={send} busy={table.busy} isGm={isGm} />
        : isGm && live.fightSetup
          ? <StartFight setup={live.fightSetup} send={send} busy={table.busy} />
          : <p className="muted">No fight under way. The Game Master starts one.</p>}
    </section>
  )
}

function StartFight({ setup, send, busy }: { setup: FightSetup; send: (f: FightBody) => void; busy: boolean }) {
  // The scene on the stage brings its own foes; the GM can change how many of each.
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(setup.scene.map(f => [f.id, f.count])))
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries(setup.setup.map(s => [s.game, s.options[0]?.id ?? ''])))
  const foes = Object.entries(counts).filter(([, n]) => n > 0).map(([id, count]) => ({ id, count }))
  if (!setup.foes.length) return <p className="muted">This adventure has no foes to fight.</p>
  return (
    <form className="fight-start" onSubmit={e => { e.preventDefault(); send({ do: 'start', foes, setup: chosen }) }}>
      <fieldset>
        <legend>Foes</legend>
        <ul className="rows">
          {setup.foes.map(f => (
            <li key={f.id} className="row">
              <label className="field">
                <span>{f.name}</span>
                <input
                  type="number" min={0} max={20} value={counts[f.id] ?? 0} aria-label={`How many: ${f.name}`}
                  onChange={e => setCounts(c => ({ ...c, [f.id]: Math.max(0, Math.min(20, Number(e.target.value) || 0)) }))}
                />
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {setup.setup.map(s => (
        <label key={s.game} className="field">
          <span>{s.label}</span>
          <select value={chosen[s.game]} onChange={e => setChosen(c => ({ ...c, [s.game]: e.target.value }))}>
            {s.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
      ))}
      <button type="submit" className="btn" disabled={busy || !foes.length}>Start the fight</button>
    </form>
  )
}

const nameIn = (view: FightView) => (id: string) => view.entities.find(e => e.id === id)?.name ?? id

/** The round, whose turn it is and who the table is waiting for, on one line. */
export function FightBar({ view }: { view: FightView }) {
  const play = view.playing.at(-1)
  return (
    <div className="fight-bar" role="group" aria-label="Turn">
      {/* Here too, because a panel open on a phone covers the hand. First, so a narrow screen never cuts it off. */}
      {yourMove(view) && <b className="chip-tag">Your move</b>}
      <span>
        {view.over ? <b>{view.over.text}</b> : <b>Round {view.round}</b>}
        {view.game.map(g => <span key={g.label}> · {g.label}: {g.value}</span>)}
      </span>
      {!view.over && play && (
        <span>
          Playing {cardName(view, play.card)}{play.combo ? ` (combo ${play.combo})` : ''}: {play.names}
          {view.active && <> · <b>{nameIn(view)(view.active)}'s turn</b></>}
        </span>
      )}
      {view.waiting?.kind === 'other' && <span role="status">{view.waiting.text}</span>}
    </div>
  )
}

/** Your cards in a few words, for the closed hand on a small screen. A fight without cards still has your moves. */
export function HandSummary({ view }: { view: FightView }) {
  const mine = view.hands.filter(h => h.mine)
  const cards = mine.flatMap(h => [...h.cards, ...h.sleeved])
  return (
    <>
      {mine.length > 0
        ? <span>Cards: {cards.length ? cards.map(c => cardName(view, c)).join(', ') : 'none yet'}</span>
        : <span>Your moves</span>}
      {yourMove(view) && <b className="chip-tag">Your move</b>}
    </>
  )
}

/** What the fight asks of you and offers you now, and the hands you play. */
export function FightMoves({ view, table }: { view: FightView; table: Live }) {
  const send = (fight: FightBody) => void table.change({ fight })
  const busy = table.busy
  const name = nameIn(view)
  const handNames = (key: string) => view.hands.find(h => h.key === key)?.names ?? key
  const can = view.can
  const play = view.playing.at(-1)
  const w = view.waiting
  const mine = view.hands.filter(h => h.mine)
  return (
    <div className="fight">
      {w && (w.kind !== 'other' || w.cancel) && (
        <div className="notice fight-waiting" role="status">
          {w.kind === 'question' && (
            <>
              <p><b>{w.entity}</b>: {w.label}?</p>
              <div className="fight-buttons" role="group" aria-label="Answer">
                {w.options?.map(o => <button key={o} type="button" className="chip" disabled={busy} onClick={() => send({ do: 'answer', value: o })}>{o}</button>)}
                {w.min !== undefined && w.max !== undefined && Array.from({ length: w.max - w.min + 1 }, (_, i) => w.min! + i).map(n => (
                  <button key={n} type="button" className="chip" disabled={busy} onClick={() => send({ do: 'answer', value: n })}>{n}</button>
                ))}
              </div>
            </>
          )}
          {w.kind === 'roll' && (
            <p>{w.text} <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'roll' })}>{w.label}</button></p>
          )}
          {w.cancel && <button type="button" className="btn ghost" disabled={busy} onClick={() => send({ do: 'cancel' })}>Cancel</button>}
        </div>
      )}

      {!view.over && (
        <div className="fight-turn">
          <div className="fight-buttons" role="group" aria-label="Your moves">
            {can.draw.map(hand => (
              <button key={`draw-${hand}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'draw', hand })}>
                {view.labels.draw}{view.hands.length > 1 && can.draw.length > 1 ? ` (${handNames(hand)})` : ''}
              </button>
            ))}
            {can.play.map(p => (
              <button key={`play-${p.hand}-${p.card}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'play', hand: p.hand, card: p.card })}>
                {p.sleeved && play ? 'Interrupt with' : 'Play'} {cardName(view, p.card)} ({handNames(p.hand)})
              </button>
            ))}
            {can.combos.map(c => (
              <button key={`combo-${c.text}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'combo', cards: c.cards })}>
                Combo: {c.text}
              </button>
            ))}
            {can.begin.map(id => (
              <button key={`begin-${id}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'begin', entity: id })}>
                Start {name(id)}'s turn
              </button>
            ))}
            {can.bonus.map(id => (
              <button key={`bonus-${id}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'bonus', entity: id })}>
                Bonus action: {name(id)}
              </button>
            ))}
            {can.finish && <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'finish' })}>Finish the card</button>}
            {can.extra.map(x => (
              <button key={`extra-${x.hand}`} type="button" className="btn" disabled={busy} onClick={() => send({ do: 'extra', hand: x.hand })}>{x.text}</button>
            ))}
            {can.endRound && <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'endRound' })}>End the round</button>}
            {can.endTurn && <button type="button" className="btn" disabled={busy} onClick={() => send({ do: 'endTurn' })}>End the turn</button>}
          </div>
          {view.active && (
            <Actions
              label={`${name(view.active)}'s actions`} name={name} busy={busy} send={send}
              actions={can.actions.filter(a => a.entity === view.active && !a.anyTime)}
            />
          )}
          <AnyTime view={view} name={name} busy={busy} send={send} />
        </div>
      )}

      {mine.length > 0 && <Hands view={view} hands={mine} label="Your cards" busy={busy} send={send} />}
    </div>
  )
}

function Hands({ view, hands, label, busy, send }: {
  view: FightView; hands: FightView['hands']; label: string; busy: boolean; send: (f: FightBody) => void
}) {
  const can = view.can
  const name = nameIn(view)
  const handNames = (key: string) => view.hands.find(h => h.key === key)?.names ?? key
  return (
    <>
      <h3>{label}</h3>
      <ul className="rows" aria-label={label}>
        {hands.map(h => (
          <li key={h.key} className="row fight-hand">
            <span><b>{h.names}</b>: {h.drawn ? (h.cards.length ? h.cards.map(c => cardName(view, c)).join(', ') : 'no cards') : 'not drawn yet'}</span>
            {h.sleeved.length > 0 && <span className="muted"> · sleeve: {h.sleeved.map(c => cardName(view, c)).join(', ')}</span>}
            {h.mine && !view.over && (
              <span className="fight-buttons">
                {can.hold.filter(x => x.hand === h.key).map(x => (
                  <button key={`hold-${x.card}`} type="button" className="chip" disabled={busy}
                    onClick={() => send({ do: 'hold', hand: h.key, card: x.card, ...(h.sleeved[0] ? { replace: h.sleeved[0] } : {}) })}>
                    Sleeve {cardName(view, x.card)}
                  </button>
                ))}
                {can.pass.filter(x => x.hand === h.key).flatMap(x => x.to.map(to => (
                  <button key={`pass-${x.card}-${to}`} type="button" className="chip" disabled={busy} onClick={() => send({ do: 'pass', hand: h.key, card: x.card, to })}>
                    Pass {cardName(view, x.card)} to {handNames(to)}
                  </button>
                )))}
                {can.joker.filter(x => x.hand === h.key).flatMap(x => x.targets.map(t => (
                  <button key={`joker-${t}`} type="button" className="chip" disabled={busy} onClick={() => send({ do: 'joker', hand: h.key, target: t })}>
                    {view.labels.joker} on {name(t)}
                  </button>
                )))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

function Fight({ view, send, busy, isGm }: { view: FightView; send: (f: FightBody) => void; busy: boolean; isGm: boolean }) {
  const theirs = view.hands.filter(h => !h.mine)
  return (
    <div className="fight">
      {theirs.length > 0 && <Hands view={view} hands={theirs} label="Hands" busy={busy} send={send} />}

      <h3>Fighters</h3>
      <ul className="rows" aria-label="Fighters">
        {view.entities.map(e => (
          <li key={e.id} className={`row fight-entity${e.active ? ' active' : ''}`} aria-label={e.name}>
            <b>{e.name}</b>{!e.inPlay && <span className="muted"> · out of the fight</span>}
            {e.values.map(v => <span key={v.label} className="live-stat">{v.label} {v.text}</span>)}
            {e.conditions.length > 0 && <span className="muted">{e.conditions.join(', ')}</span>}
          </li>
        ))}
      </ul>

      {isGm && <ByHand view={view} busy={busy} send={send} />}

      <h3>What happened</h3>
      <ol className="slice-log fight-log" aria-label="What happened">
        {view.log.slice(-30).reverse().map(l => <li key={l.n}>{l.text}</li>)}
      </ol>

      {isGm && (
        <button type="button" className="btn ghost" disabled={busy} onClick={() => {
          if (view.over || window.confirm('End the fight now? Everyone\'s values stay as they are.')) send({ do: 'end' })
        }}>
          End the fight
        </button>
      )}
    </div>
  )
}

/** The actions on offer, then who each is aimed at. */
function Actions({ label, actions, name, busy, send }: {
  label: string; actions: Action[]; name: (id: string) => string; busy: boolean; send: (f: FightBody) => void
}) {
  const [aim, setAim] = useState<Action | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  if (!actions.length) return null
  const current = aim && actions.find(a => a.entity === aim.entity && a.action === aim.action && a.row === aim.row)
  const go = (a: Action, targets: string[]) => {
    setAim(null)
    setPicked([])
    send({
      do: 'act', entity: a.entity, action: a.action, ...(a.row !== undefined ? { row: a.row } : {}),
      ...(a.many ? { targets } : targets[0] !== undefined ? { target: targets[0] } : {}),
    })
  }
  return (
    <>
      <div className="fight-buttons" role="group" aria-label={label}>
        {actions.map(a => (
          <button key={`${a.entity}-${a.action}-${a.row ?? ''}`} type="button" className={`chip${current === a ? ' active' : ''}`} disabled={busy}
            onClick={() => (a.targets ? (setAim(a), setPicked([])) : go(a, []))}>
            {a.label}{a.row ? ` (${a.row})` : ''}
          </button>
        ))}
      </div>
      {current?.targets && (
        <div className="fight-buttons" role="group" aria-label={`Aim ${current.label}`}>
          {current.targets.map(t => (
            <button key={t} type="button" className={`chip${picked.includes(t) ? ' active' : ''}`} aria-pressed={picked.includes(t)} disabled={busy}
              onClick={() => (current.many ? setPicked(p => (p.includes(t) ? p.filter(x => x !== t) : [...p, t])) : go(current, [t]))}>
              {name(t)}
            </button>
          ))}
          {current.many && <button type="button" className="btn" disabled={busy || !picked.length} onClick={() => go(current, picked)}>Go</button>}
          <button type="button" className="btn ghost" onClick={() => setAim(null)}>Cancel</button>
        </div>
      )}
    </>
  )
}

/** What can be done at any time, on anyone's turn: for each of your fighters in turn. */
function AnyTime({ view, name, busy, send }: { view: FightView; name: (id: string) => string; busy: boolean; send: (f: FightBody) => void }) {
  const mine = [...new Set(view.can.actions.filter(a => a.anyTime).map(a => a.entity))]
  const [who, setWho] = useState('')
  if (!mine.length) return null
  const chosen = mine.includes(who) ? who : mine[0]!
  return (
    <details className="fight-any-time">
      <summary>Any time</summary>
      {mine.length > 1 && (
        <label className="field">
          <span>Who</span>
          <select value={chosen} onChange={e => setWho(e.target.value)}>
            {mine.map(id => <option key={id} value={id}>{name(id)}</option>)}
          </select>
        </label>
      )}
      <Actions label={`${name(chosen)}: any time`} name={name} busy={busy} send={send}
        actions={view.can.actions.filter(a => a.anyTime && a.entity === chosen)} />
    </details>
  )
}

/** The GM's hand on the fight: game values the GameSet lets the GM set, and conditions. */
function ByHand({ view, busy, send }: { view: FightView; busy: boolean; send: (f: FightBody) => void }) {
  const [entity, setEntity] = useState('')
  if (view.over) return null
  const target = view.entities.find(e => e.id === entity && e.inPlay)
  return (
    <details className="fight-by-hand">
      <summary>By hand</summary>
      {view.byHand.map(b => (
        <label key={b.game} className="check">
          <input type="checkbox" checked={b.value === true} disabled={busy} onChange={e => send({ do: 'set', game: b.game, value: e.target.checked })} />
          {' '}{b.label}
        </label>
      ))}
      <label className="field">
        <span>Set or clear a condition on</span>
        <select value={entity} onChange={e => setEntity(e.target.value)}>
          <option value="">Choose</option>
          {view.entities.filter(e => e.inPlay).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>
      {target && (
        <label className="field">
          <span>Condition</span>
          <select value="" disabled={busy} onChange={e => {
            const condition = e.target.value
            if (!condition) return
            const has = target.conditions.some(c => c.toLowerCase() === condition.replace(/-/g, ' ').toLowerCase())
            send({ do: 'condition', entity: target.id, condition, on: !has })
          }}>
            <option value="">Choose</option>
            {view.conditions.map(c => <option key={c} value={c}>{c.replace(/-/g, ' ')}</option>)}
          </select>
        </label>
      )}
    </details>
  )
}
