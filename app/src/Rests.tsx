// Between scenes (VTTER-232): the rest the GM offers, taken by each player for their own character, the rolls a character may
// make by itself, and who has come over to whose side. What a rest restores, what it asks and what a roll is are the
// GameSet's, and the API works them out: this only shows what the view holds.
import { useState } from 'react'
import type { Game, LiveChange, LiveView } from './api/types.ts'
import { sceneLabel } from './engine/adventure.ts'
import { characterNames } from './engine/live.ts'

type Rest = NonNullable<LiveView['rest']>
type Seat = Rest['seats'][number]
type Change = (c: LiveChange) => Promise<boolean>

/** Takes the rest for one character, or answers what it asks. `name` says whose it is, for the GM. */
export function TakeRest({ rest, seat, busy, change, name }: { rest: Rest; seat: Seat; busy: boolean; change: Change; name?: string }) {
  const [number, setNumber] = useState('')
  const { ask } = seat
  const about = { n: rest.n, characterId: seat.characterId }
  const answer = (value: string | number) => void change({ rest: { do: 'answer', ...about, value } })
  if (!ask) {
    return (
      <button type="button" className={name ? 'account-btn' : 'roll'} disabled={busy || !seat.can} aria-label={name && `Rest ${name}`} onClick={() => void change({ rest: { do: 'take', ...about } })}>
        {name ? 'Rest' : 'Take the rest'}
      </button>
    )
  }
  return (
    <div className="rest-ask" role="group" aria-label={name ? `${name}: ${ask.label}` : ask.label}>
      <span>{ask.label}</span>
      {ask.options
        ? ask.options.map(o => <button key={o} type="button" className="chip" disabled={busy} onClick={() => answer(o)}>{sceneLabel(o)}</button>)
        : (
          <form onSubmit={e => { e.preventDefault(); if (number !== '') answer(Number(number)) }}>
            <input type="number" required aria-label={ask.label} min={ask.min} max={ask.max} value={number} onChange={e => setNumber(e.target.value)} />
            <button type="submit" className="btn" disabled={busy}>OK</button>
          </form>
        )}
    </div>
  )
}

/** Over the stage: the rest on offer to your character. It can wait: your sheet's panel keeps it. */
export function RestPrompt({ view, own, busy, change }: { view: LiveView; own?: string; busy: boolean; change: Change }) {
  const [later, setLater] = useState<number>()
  const { rest } = view
  const seat = rest?.seats.find(s => s.characterId === own)
  if (!rest || !seat?.can || later === rest.n) return null
  return (
    <div className="stage-check" role="group" aria-label="A rest is on offer">
      <p><b>{rest.label}</b></p>
      {rest.help && <p className="muted">{rest.help}</p>}
      <div className="form-actions">
        <TakeRest rest={rest} seat={seat} busy={busy} change={change} />
        <button type="button" className="account-btn" onClick={() => setLater(rest.n)}>Not now</button>
      </div>
    </div>
  )
}

/** By your sheet: the rest on offer, the rolls you may make between fights, and who is with you. */
export function SheetRests({ view, own, busy, change }: { view: LiveView; own?: string; busy: boolean; change: Change }) {
  const { rest } = view
  const seat = rest?.seats.find(s => s.characterId === own)
  const rolls = (view.rolls ?? []).filter(r => r.characterId === own)
  const allies = (view.allies ?? []).filter(a => a.characterId === own)
  if (!own || (!seat && !rolls.length && !allies.length)) return null
  return (
    <section className="panel" aria-labelledby="sheet-rests">
      <h2 id="sheet-rests">Between fights</h2>
      {allies.map((a, i) => <p key={i}>{a.name} is with you{a.fights ? ' and fights beside you' : ''}.</p>)}
      {rest && seat && (
        <div className="rest-row">
          <span><b>{rest.label}</b>{rest.help && <><br /><span className="muted">{rest.help}</span></>}</span>
          {seat.done ? <span className="muted">Taken</span> : seat.can ? <TakeRest rest={rest} seat={seat} busy={busy} change={change} /> : <span className="muted">You can't take it now</span>}
        </div>
      )}
      {rolls.map(r => (
        <div key={r.action} className="rest-row">
          <span><b>{r.label}</b>{r.help && <><br /><span className="muted">{r.help}</span></>}</span>
          <button type="button" className="account-btn" disabled={busy} onClick={() => void change({ rest: { do: 'roll', characterId: r.characterId, action: r.action } })}>Roll</button>
        </div>
      ))}
    </section>
  )
}

/** Who has come over to whose side, for a player: the GM has it in the story panel. */
export function Allies({ game, view }: { game: Game; view: LiveView }) {
  const nameOf = characterNames(game)
  if (!view.allies?.length || view.cast) return null
  return (
    <section className="panel" aria-labelledby="allies-title">
      <h2 id="allies-title">Allies</h2>
      <ul className="rows">
        {view.allies.map((a, i) => <li key={i} className="row"><span><b>{a.name}</b> <span className="muted">is with {nameOf(a.characterId)}</span></span></li>)}
      </ul>
    </section>
  )
}
