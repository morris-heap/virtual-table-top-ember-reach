// The GM's checks (VTTER-228): call for one the scene has written, or any other, then see every total and how it came out.
// Players are told what to roll, and read how it came out unless the GM ticks Secret (VTTER-333). What can be picked, and every game word, is the Game's GameSet's.
import { useState } from 'react'
import type { Game, LiveChange, LiveView } from './api/types.ts'
import CallForm, { partyOf, SecretTick, WhoRolls, type Seat } from './CallForm.tsx'
import { checkLine, difficultyName, LIMITS, normaliseScene, rulesOf } from './engine/adventure.ts'
import { rollerOf, type RollerDef } from './engine/roller.ts'
import { CheckRoll, type ReadyRoll } from './CheckRoll.tsx'
import { useCallDraft } from './useCallDraft.ts'
import type { CalledView, CheckCall } from '../../api/src/table-checks.ts'

type Act = (check: Extract<LiveChange, { check: unknown }>['check']) => void

/** What still needs the GM, and the newest, newest first. The rest are out of the way. */
export const unsettled = (called: CalledView[]) => [...called].reverse().filter((c, i) => i === 0 || c.seats.some(s => !s.result || s.result.offers))

export default function CheckCalls({ game, view, busy, change, onRoll }: {
  game: Game; view: LiveView; busy: boolean; change: (c: LiveChange) => Promise<boolean>; onRoll: (roll: ReadyRoll) => void
}) {
  const roller = rollerOf(view.gameSet)
  const rules = rulesOf(view.gameSet)
  const { draft, set, called: remember } = useCallDraft(game.id, view.gameSet)
  const called = view.calls?.called
  if (!roller?.table || !called) return null
  const party = partyOf(game, view)
  const who = party.filter(p => !draft.left.includes(p.id)).map(p => p.id)
  const scene = game.adventureContent?.scenes.find(s => s.id === view.stage.sceneId)
  const written = scene ? normaliseScene(scene).checks ?? [] : []
  const act: Act = check => void change({ check })
  const call = (c: CheckCall) => {
    act({ do: 'call', call: c })
    // Only for the one it was ticked for.
    set({ secret: false })
  }
  const { name } = roller.check
  const now = unsettled(called)
  const earlier = [...called].reverse().filter(c => !now.includes(c))
  const row = (c: CalledView) => <Called key={c.n} check={c} view={view} roller={roller} party={party} busy={busy} act={act} onRoll={onRoll} />
  return (
    <section className="panel" aria-labelledby="checks-title">
      <h2 id="checks-title">Call for a {name}</h2>
      {now.length > 0 && <ul className="rows" aria-label="Called">{now.map(row)}</ul>}
      {party.length === 0
        ? <p className="muted">Nobody has brought a character yet.</p>
        : (
          <>
            <WhoRolls draft={draft} set={set} party={party} />
            <SecretTick draft={draft} set={set} />
            {written.length > 0 && (
              <ul className="rows" aria-label="In this scene">
                {written.map(c => (
                  <li key={c.id} className="row check-row">
                    <span><b>{c.label || c.attribute}</b><br /><span className="muted">{checkLine(c, rules)}</span></span>
                    <button
                      type="button" className="account-btn" disabled={busy || !who.length} aria-label={`Call for ${c.label || checkLine(c, rules)}`}
                      onClick={() => call({
                        label: c.label, attribute: c.attribute, skill: c.skill, kind: c.kind, dc: c.dc, ups: 0, downs: 0, characterIds: who,
                        ...(draft.secret ? { secret: true } : {}),
                      })}
                    >
                      Call
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <details open={written.length === 0 && called.length === 0}>
              <summary>Another {name}</summary>
              <CallForm game={game} roller={roller} party={party} draft={draft} set={set} busy={busy} apart onCall={c => { call(c); remember() }} />
            </details>
          </>
        )}
      {earlier.length > 0 && (
        <details>
          <summary>Earlier</summary>
          <ul className="rows" aria-label="Earlier">{earlier.map(row)}</ul>
        </details>
      )}
    </section>
  )
}

interface CalledProps { check: CalledView; view: LiveView; roller: RollerDef; party: Seat[]; busy: boolean; act: Act; onRoll: (roll: ReadyRoll) => void }

/** One check: who hasn't rolled, every total, and what is left for the GM to settle. */
export function Called({ check: c, view, roller, party, busy, act, onRoll }: CalledProps) {
  const waits = c.seats.some(s => !s.result)
  const rules = rulesOf(view.gameSet)
  return (
    <li className="row called">
      <div className="check-row">
        <span>
          <b>{c.label || c.what}</b><br />
          <span className="muted">
            {c.label && `${c.what} · `}{roller.check.targetLabel} {c.dc} {c.difficulty ?? difficultyName(c.dc, rules)}{c.against && ` against ${c.against}`}{c.secret && ' · Secret'}
          </span>
        </span>
        <button type="button" className="account-btn" disabled={busy} onClick={() => act({ do: 'cancel', n: c.n })}>{waits ? 'Take back' : 'Clear'}</button>
      </div>
      {c.group && (
        <p role="status">
          <b>{c.group.succeeded} of {c.seats.length}</b> succeeded, {c.group.need} needed
          {c.group.done && <>: the group <b>{c.group.passed ? 'succeeds' : 'fails'}</b></>}
        </p>
      )}
      {c.seats.map(s => (s.result
        ? (
          <div key={s.characterId} className={`check-result tone-${s.result.tone}`}>
            <p><b>{s.who}</b> {s.result.total}: <b>{s.result.degree}</b>{s.result.natural && roller.check.degrees.some(d => d.natural === s.result!.natural) ? ` (natural ${s.result.natural})` : ''}</p>
            <p className="muted">{s.result.hint}{s.helper?.gave && ` ${s.helper.who} helped, and shares what comes of it.`}</p>
            {s.result.offers && (
              <p className="row-actions">
                <button type="button" className="account-btn" disabled={busy} onClick={() => act({ do: 'settle', n: c.n, characterId: s.characterId, pot: false })}>{s.result.offers}</button>
                <button type="button" className="account-btn" disabled={busy} onClick={() => act({ do: 'settle', n: c.n, characterId: s.characterId, pot: true })}>Take 1 {roller.tokens?.pot?.label}</button>
              </p>
            )}
          </div>
        )
        : <Waiting key={s.characterId} n={c.n} seat={s} view={view} roller={roller} party={party} busy={busy} act={act} onRoll={onRoll} />))}
    </li>
  )
}

function Waiting({ n, seat, view, roller, party, busy, act, onRoll }: Omit<CalledProps, 'check'> & { n: number; seat: CalledView['seats'][number] }) {
  const [reason, setReason] = useState('')
  const { characterId } = seat
  const { potSpend, help } = roller.table!
  const buys = roller.tokens?.potRules?.spend?.items.find(i => i.id === potSpend?.id)
  const prompt = view.calls?.prompts.find(p => p.n === n && p.characterId === characterId)
  const others = party.filter(p => p.id !== characterId)
  return (
    <details className="check-waiting">
      <summary>{seat.who} <span className="muted">hasn't rolled{seat.helper && `. ${seat.helper.who} ${seat.helper.gave ? 'helps' : 'may help'}`}</span></summary>
      {help && !seat.helper?.gave && others.length > 0 && (
        <label className="field"><span>Who may help</span>
          <select value={seat.helper?.characterId ?? ''} disabled={busy} onChange={e => act({ do: 'helper', n, characterId, helper: e.target.value || null })}>
            <option value="">Nobody</option>
            {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {buys && seat.hindered === undefined && (
        <form className="check-hinder" onSubmit={e => { e.preventDefault(); if (reason.trim()) act({ do: 'hinder', n, characterId, reason: reason.trim() }) }}>
          <label className="field"><span>{buys.label}: why? They see this.</span>
            <input value={reason} maxLength={LIMITS.checkLabelMax} onChange={e => setReason(e.target.value)} />
          </label>
          <button type="submit" className="account-btn" disabled={busy || !reason.trim()}>Spend 1 {roller.tokens?.pot?.label}</button>
        </form>
      )}
      {seat.hindered !== undefined && <p className="muted">{seat.hindered}</p>}
      {prompt && <CheckRoll view={view} prompt={prompt} busy={busy} named verb="Roll for them" onRoll={onRoll} />}
    </details>
  )
}
