// Where a Game is in its adventure (VTTER-230): not started, in a session, paused or finished. PlayBar says so across the top of
// the table while nothing is being played, with the GM's next step beside it; AdventureProgress sits with the adventure (in the
// GM panel, or a player's Table), with the session's end, the adventure's end and what the Game has played. The API allows each step; these only offer it.
import { useState } from 'react'
import { adventuresApi, builtInsApi, gamesApi } from './api/client.ts'
import type { AdventureRef, EndResult, Game } from './api/types.ts'
import { memberName, partyWarning } from './engine/game.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { liveDefinition } from './engine/live.ts'
import { describeWriteBack } from './engine/writeBack.ts'
import { useLoad } from './useLoad.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

/** Who is coming, and what the GM may want to put right first. Nothing here stops the start. */
function StartForm({ game, busy, onStart, onCancel }: { game: Game; busy: boolean; onStart: () => void; onCancel: () => void }) {
  const players = game.solo ? game.members : game.members.filter(m => m.role === 'player')
  const without = players.filter(m => !m.character)
  const warning = partyWarning(game.members, game.gameSet)
  return (
    <div className="play-form" role="group" aria-label="Start the adventure">
      {players.length > 0 && (
        <ul className="play-party">
          {players.map(m => (
            <li key={m.playerId || m.displayName}><b>{memberName(m)}</b> <span className="muted">{m.character ? m.character.name : 'No character yet'}</span></li>
          ))}
        </ul>
      )}
      {players.length === 0
        ? <p className="notice warn">Nobody has joined yet. You can still start.</p>
        : without.length > 0 && <p className="notice warn">Without a character: {without.map(memberName).join(', ')}. You can still start, and they can bring one later.</p>}
      {warning && <p className="notice warn">{warning}</p>}
      <p className="fine">Each character starts from its sheet, the first scene opens and the first session begins.</p>
      <div className="form-actions">
        <button type="button" className="account-btn primary" disabled={busy} onClick={onStart}>Start</button>
        <button type="button" className="account-btn" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}

const keyOf = (a: AdventureRef) => `${a.source}:${a.id}`

/** The GM picks what the Game plays next: the next one in a Saga first, then built-in adventures and their own. */
function NextForm({ game, busy, onPick, onCancel }: { game: Game; busy: boolean; onPick: (a: AdventureRef) => void; onCancel: () => void }) {
  const gameSet = game.gameSet ?? DEFAULT_GAME_SET
  const found = useLoad(async () => {
    const [sagas, builtIn, own] = await Promise.all([
      gamesApi.upNext(game.id).then(r => r.sagas), builtInsApi.list(), game.solo ? Promise.resolve([]) : adventuresApi.list(),
    ])
    const fits = (a: { gameSet?: string }) => (a.gameSet ?? DEFAULT_GAME_SET) === gameSet
    return { sagas, builtIn: builtIn.filter(a => fits(a) && (!game.solo || a.soloPlayable)), own: own.filter(fits) }
  }, [game.id, game.solo, gameSet])
  const [picked, setPicked] = useState<string | null>(null)
  if (found.state.status !== 'ready') {
    return <p className={found.state.status === 'error' ? 'notice error' : 'muted'} role="status">{found.state.status === 'error' ? found.state.message : 'Loading adventures…'}</p>
  }
  const { sagas, builtIn, own } = found.state.data
  // What a Saga has next is offered by name there, and not again below.
  const inSaga = new Set(sagas.map(s => keyOf(s.adventure)))
  const groups = [
    { label: 'Next in your Sagas', rows: sagas.filter((s, i) => sagas.findIndex(x => keyOf(x.adventure) === keyOf(s.adventure)) === i).map(s => ({ key: keyOf(s.adventure), title: `${s.title} (${s.saga})` })) },
    { label: 'Built-in', rows: builtIn.map(a => ({ key: keyOf({ source: 'builtin', id: a.id }), title: a.title })).filter(a => !inSaga.has(a.key)) },
    { label: 'Yours', rows: own.map(a => ({ key: keyOf({ source: 'own', id: a.id }), title: a.title })).filter(a => !inSaga.has(a.key)) },
  ].filter(g => g.rows.length)
  const value = picked ?? groups.find(g => g.label === 'Next in your Sagas')?.rows[0].key ?? ''
  return (
    <form className="play-form" aria-label="Choose the next adventure" onSubmit={e => {
      e.preventDefault()
      const at = value.indexOf(':')
      if (at > 0) onPick({ source: value.slice(0, at) as AdventureRef['source'], id: value.slice(at + 1) })
    }}>
      <label className="field">
        <span>Next adventure</span>
        <select value={value} disabled={busy} onChange={e => setPicked(e.target.value)}>
          <option value="">Pick an adventure</option>
          {groups.map(g => <optgroup key={g.label} label={g.label}>{g.rows.map(a => <option key={a.key} value={a.key}>{a.title}</option>)}</optgroup>)}
        </select>
      </label>
      <p className="fine">The players, their characters and the table log stay.</p>
      <div className="form-actions">
        <button type="submit" className="account-btn primary" disabled={busy || !value}>Choose it</button>
        <button type="button" className="account-btn" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

/** Across the top while no session is under way. Nothing with one: the table is then the game's. */
export function PlayBar({ game, table }: { game: Game; table: Live }) {
  const [open, setOpen] = useState<'start' | 'next' | null>(null)
  const play = table.live?.play
  if (!play || play.status === 'running') return null
  const isGm = game.role === 'gm'
  const title = play.played.at(-1)?.title
  const text = play.status === 'paused'
    ? isGm ? `Paused after session ${play.session}. Everything is saved.` : 'Paused until the Game Master resumes.'
    : play.status === 'new'
      ? isGm ? "The adventure hasn't started." : 'Waiting for the Game Master to start the adventure.'
      : `${title ?? 'The adventure'} is finished.${isGm ? '' : ' The Game Master chooses what comes next.'}`
  // A form belongs to the state it was opened in: someone else's step, or another tab's, puts it away.
  const form = isGm && open === 'start' && play.status === 'new' ? 'start' : isGm && open === 'next' && play.status !== 'paused' ? 'next' : null
  const take = async (work: Promise<boolean>) => { if (await work) setOpen(null) }
  return (
    <section className="play-bar" aria-label="Adventure progress">
      <p role="status">{text}</p>
      {isGm && !form && (
        <span className="row-actions">
          {play.status === 'paused' && <button type="button" className="account-btn primary" disabled={table.busy} onClick={() => void table.step('resume')}>Resume</button>}
          {play.status === 'new' && <button type="button" className="account-btn primary" disabled={table.busy} onClick={() => setOpen('start')}>Start adventure…</button>}
          {(play.status === 'finished' || play.played.length > 0) && play.status !== 'paused' && (
            <button type="button" className={`account-btn${play.status === 'finished' ? ' primary' : ''}`} disabled={table.busy} onClick={() => setOpen('next')}>
              {play.status === 'finished' ? 'Choose the next adventure…' : 'Choose another…'}
            </button>
          )}
        </span>
      )}
      {form === 'start' && <StartForm game={game} busy={table.busy} onStart={() => void take(table.step('start'))} onCancel={() => setOpen(null)} />}
      {form === 'next' && <NextForm game={game} busy={table.busy} onPick={a => void take(table.step('next', a))} onCancel={() => setOpen(null)} />}
    </section>
  )
}

/** The GM's control to end the adventure: asks once, then shows what was written back. */
export function EndAdventure({ table, under, onEnding }: {
  table: Live; /** The adventure is under way. */ under: boolean
  /** The GM has said yes, before the API answers. */
  onEnding?: () => void
}) {
  const gameSet = table.live?.gameSet
  const written = liveDefinition(gameSet).character.filter(p => p.writeBack).map(p => p.label).join(', ')
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<EndResult | null>(null)
  const confirm = async () => {
    setWorking(true)
    onEnding?.()
    const r = await table.end()
    setWorking(false)
    setAsking(false)
    if (r) setResult(r)
  }
  if (under) {
    return asking
      ? (
        <p className="notice">
          Ending the adventure writes each character's {written} to their sheet. Everything else goes back to the start. You can then choose the next adventure.{' '}
          <button type="button" disabled={working} onClick={() => void confirm()}>End it and write back</button>{' '}
          <button type="button" disabled={working} onClick={() => setAsking(false)}>Cancel</button>
        </p>
      )
      : <button type="button" className="account-btn" onClick={() => { setAsking(true); setResult(null) }}>End the adventure…</button>
  }
  if (!result || table.live?.play?.status !== 'finished') return null
  return (
    <div role="status">
      <p>The adventure ended.</p>
      {result.characters.length > 0 && <ul>{result.characters.map(r => <li key={r.characterId}>{r.name}: {describeWriteBack(r.changes, gameSet)}</li>)}</ul>}
    </div>
  )
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** With the adventure: the session under way, the GM's way out of it, and the adventures this Game has played. */
export function AdventureProgress({ game, table }: { game: Game; table: Live }) {
  // An API older than this sends no progress: its table is always open, as it was.
  const { live } = table
  if (!live) return null
  const { status, session, played } = live.play ?? { status: 'running', session: 0, played: [] }
  const under = status === 'running' || status === 'paused'
  return (
    <>
      {under && session > 0 && <p className="muted">Session {session}{status === 'paused' ? ', paused' : ''}</p>}
      {game.role === 'gm' && (
        <div className="play-controls">
          {live.play && status === 'running' && <button type="button" className="account-btn" disabled={table.busy} onClick={() => void table.step('pause')}>End session</button>}
          <EndAdventure table={table} under={under} />
        </div>
      )}
      {played.length > 0 && (
        <>
          <h3>Played before</h3>
          <ul className="rows" aria-label="Played before">
            {[...played].reverse().map(p => (
              <li key={p.endedAt} className="row">
                <b>{p.title}</b>
                <span className="muted">{p.startedAt && day(p.startedAt) !== day(p.endedAt) ? `${day(p.startedAt)} to ${day(p.endedAt)}` : day(p.endedAt)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
