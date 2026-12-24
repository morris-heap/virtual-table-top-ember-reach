// The GM's checks (VTTER-228): call for one the scene has written, or any other, then see every total and how it came out.
// Players are told what to roll, and read how it came out unless the GM ticks Secret (VTTER-333). What can be picked, and every game word, is the Game's GameSet's.
import { useState } from 'react'
import type { Game, LiveChange, LiveView } from './api/types.ts'
import { checkLine, checkSkillsOf, CHECK_KINDS, difficultyName, LIMITS, normaliseScene, rulesOf } from './engine/adventure.ts'
import { rollerOf, type RollerDef } from './engine/roller.ts'
import { CheckRoll, type ReadyRoll } from './CheckRoll.tsx'
import { MAX_COUNT, MAX_TARGET, type CalledView, type CheckCall } from '../../api/src/table-checks.ts'

type Act = (check: Extract<LiveChange, { check: unknown }>['check']) => void
const KIND_NAMES: Record<CheckCall['kind'], string> = { single: 'Each for themselves', group: 'As a group', contest: 'Against someone' }

export default function CheckCalls({ game, view, busy, change, onRoll }: {
  game: Game; view: LiveView; busy: boolean; change: (c: LiveChange) => Promise<boolean>; onRoll: (roll: ReadyRoll) => void
}) {
  const roller = rollerOf(view.gameSet)
  const rules = rulesOf(view.gameSet)
  const [left, setLeft] = useState<string[]>([])
  const [secret, setSecret] = useState(false)
  const called = view.calls?.called
  if (!roller?.table || !called) return null
  const party = view.characters.map(c => ({ id: c.characterId, name: game.members.find(m => m.character?.id === c.characterId)?.character?.name ?? 'A character' }))
  const who = party.filter(p => !left.includes(p.id)).map(p => p.id)
  const scene = game.adventureContent?.scenes.find(s => s.id === view.stage.sceneId)
  const written = scene ? normaliseScene(scene).checks ?? [] : []
  const act: Act = check => void change({ check })
  const call = (c: Omit<CheckCall, 'characterIds'>) => {
    act({ do: 'call', call: { ...c, characterIds: who, ...(secret ? { secret: true } : {}) } })
    // Only for the one it was ticked for.
    setSecret(false)
  }
  const { name } = roller.check
  // On top: what still needs the GM, and the newest. The rest are out of the way.
  const all = [...called].reverse()
  const now = all.filter((c, i) => i === 0 || c.seats.some(s => !s.result || s.result.offers))
  const row = (c: CalledView) => <Called key={c.n} check={c} view={view} roller={roller} party={party} busy={busy} act={act} onRoll={onRoll} />
  return (
    <section className="panel" aria-labelledby="checks-title">
      <h2 id="checks-title">Call for a {name}</h2>
      {now.length > 0 && <ul className="rows" aria-label="Called">{now.map(row)}</ul>}
      {party.length === 0
        ? <p className="muted">Nobody has brought a character yet.</p>
        : (
          <>
            <fieldset className="check-who">
              <legend>Who rolls</legend>
              {party.map(p => (
                <label key={p.id} className="check">
                  <input type="checkbox" checked={!left.includes(p.id)} onChange={e => setLeft(l => (e.target.checked ? l.filter(x => x !== p.id) : [...l, p.id]))} />
                  <span>{p.name}</span>
                </label>
              ))}
            </fieldset>
            <label className="check">
              <input type="checkbox" checked={secret} onChange={e => setSecret(e.target.checked)} />
              <span>Secret: players see only their total, not how it came out</span>
            </label>
            {written.length > 0 && (
              <ul className="rows" aria-label="In this scene">
                {written.map(c => (
                  <li key={c.id} className="row check-row">
                    <span><b>{c.label || c.attribute}</b><br /><span className="muted">{checkLine(c, rules)}</span></span>
                    <button
                      type="button" className="account-btn" disabled={busy || !who.length} aria-label={`Call for ${c.label || checkLine(c, rules)}`}
                      onClick={() => call({ label: c.label, attribute: c.attribute, skill: c.skill, kind: c.kind, dc: c.dc, ups: 0, downs: 0 })}
                    >
                      Call
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <details open={written.length === 0 && called.length === 0}>
              <summary>Another {name}</summary>
              <CallForm game={game} roller={roller} busy={busy || !who.length} onCall={call} />
            </details>
          </>
        )}
      {all.length > now.length && (
        <details>
          <summary>Earlier</summary>
          <ul className="rows" aria-label="Earlier">{all.filter(c => !now.includes(c)).map(row)}</ul>
        </details>
      )}
    </section>
  )
}

const OTHER = 'other'
const THEIRS = 'theirs'

function CallForm({ game, roller, busy, onCall }: { game: Game; roller: RollerDef; busy: boolean; onCall: (c: Omit<CheckCall, 'characterIds'>) => void }) {
  const rules = rulesOf(game.gameSet)
  const start = rules.checks.default
  const [label, setLabel] = useState('')
  const [attribute, setAttribute] = useState(start.attribute)
  const [skill, setSkill] = useState(start.skill)
  const [kind, setKind] = useState<CheckCall['kind']>('single')
  const [target, setTarget] = useState(String(rules.checks.difficulties.find(d => d.name === start.difficulty)?.dc ?? OTHER))
  const [other, setOther] = useState('')
  const [foe, setFoe] = useState('')
  const [foeAttribute, setFoeAttribute] = useState(start.attribute)
  const [bonus, setBonus] = useState(0)
  const [ups, setUps] = useState(0)
  const [downs, setDowns] = useState(0)

  const { contest } = roller.table!
  const cast = (['npcs', 'enemies'] as const).flatMap(list => (game.adventureContent?.[list] ?? []).map(x => ({ key: `${list} ${x.id}`, list, id: x.id, name: x.name })))
  const against = kind === 'contest' && contest ? cast.find(x => x.key === foe) : undefined
  const dc = target === OTHER ? Number(other) : Number(target)
  const fits = !!against || (Number.isInteger(dc) && dc >= 1 && dc <= MAX_TARGET)
  const { modifier } = roller.check
  const count = (text: string, value: number, set: (n: number) => void) => (
    <label className="field"><span>{text}</span>
      <input type="number" min={0} max={MAX_COUNT} value={value} onChange={e => set(Math.min(MAX_COUNT, Math.max(0, Math.trunc(Number(e.target.value)) || 0)))} />
    </label>
  )
  return (
    <form
      className="form check-form"
      onSubmit={e => {
        e.preventDefault()
        if (busy || !fits) return
        onCall({
          label: label.trim(), attribute, skill: skill === THEIRS ? null : skill, kind, ups, downs,
          ...(against ? { against: { list: against.list, id: against.id, attribute: foeAttribute, bonus } } : { dc }),
        })
        setLabel('')
      }}
    >
      <label className="field"><span>What for (only you see this)</span>
        <input value={label} maxLength={LIMITS.checkLabelMax} onChange={e => setLabel(e.target.value)} />
      </label>
      <div className="check-pair">
        <label className="field"><span>Attribute</span>
          <select value={attribute} onChange={e => setAttribute(e.target.value)}>{rules.attributes.map(a => <option key={a}>{a}</option>)}</select>
        </label>
        <label className="field"><span>Skill</span>
          <select value={skill} onChange={e => setSkill(e.target.value)}>
            <option value="">None</option>
            <option value={THEIRS}>The player picks</option>
            {checkSkillsOf(rules).map(s => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="field"><span>How they roll</span>
          <select value={kind} onChange={e => setKind(e.target.value as CheckCall['kind'])}>{CHECK_KINDS.map(k => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}</select>
        </label>
        {kind === 'contest' && contest && cast.length > 0 && (
          <label className="field"><span>Against</span>
            <select value={foe} onChange={e => setFoe(e.target.value)}>
              <option value="">Nobody listed</option>
              {cast.map(x => <option key={x.key} value={x.key}>{x.name}</option>)}
            </select>
          </label>
        )}
        {against
          ? (
            <>
              <label className="field"><span>Their Attribute</span>
                <select value={foeAttribute} onChange={e => setFoeAttribute(e.target.value)}>{rules.attributes.map(a => <option key={a}>{a}</option>)}</select>
              </label>
              {count('Their skill, if they have it', bonus, setBonus)}
            </>
          )
          : (
            <label className="field"><span>{roller.check.targetLabel}</span>
              <select value={target} onChange={e => setTarget(e.target.value)}>
                {rules.checks.difficulties.map(d => <option key={d.dc} value={d.dc}>{d.name} ({d.dc})</option>)}
                <option value={OTHER}>Another number</option>
              </select>
            </label>
          )}
        {!against && target === OTHER && (
          <label className="field"><span>Number</span>
            <input type="number" min={1} max={MAX_TARGET} value={other} onChange={e => setOther(e.target.value)} />
          </label>
        )}
        {modifier && count(modifier.up.many, ups, setUps)}
        {modifier && count(modifier.down.many, downs, setDowns)}
      </div>
      <div className="form-actions"><button type="submit" className="account-btn primary" disabled={busy || !fits}>Call for it</button></div>
    </form>
  )
}

interface CalledProps { check: CalledView; view: LiveView; roller: RollerDef; party: { id: string; name: string }[]; busy: boolean; act: Act; onRoll: (roll: ReadyRoll) => void }

/** One check: who hasn't rolled, every total, and what is left for the GM to settle. */
function Called({ check: c, view, roller, party, busy, act, onRoll }: CalledProps) {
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
